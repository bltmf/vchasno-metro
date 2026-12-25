/**
 * Cloudflare Worker for @vchasno_khmetro_bot:
 *  - POST /api/reminders  -> schedule single or double (+5 min) trip reminders from Mini App
 *  - POST /api/reminders/cancel -> cancel a scheduled reminder
 *  - POST /webhook        -> Telegram bot webhook (/start, /bug report flow, admin /reply /test /stats /broadcast)
 *  - ReminderQueue        -> Durable Object that delivers due reminders by alarm
 *  - Cron (every 5 min)   -> move reminders left in KV by older versions into ReminderQueue
 *
 * Secrets (stored securely via `wrangler secret put`, NEVER in Git):
 *  - BOT_TOKEN
 *  - WEBHOOK_SECRET
 *  - ADMIN_CHAT_ID
 */

import { ReminderQueue, isPermanentFailure } from './reminder-queue.js';
import { formatConfirmation } from './reminder-text.js';
import { escapeHtml, sendTelegramMessage, tgApi } from './telegram.js';

export { ReminderQueue };

const MINI_APP_URL = 'https://bltmf.github.io/vchasno-metro/';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const USER_REFRESH_MS = 24 * 60 * 60 * 1000;
// Reading a KV value takes one operation, and an invocation may use 1000 in total
const LEGACY_BATCH = 300;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function getQueue(env) {
  return env.REMINDER_QUEUE.get(env.REMINDER_QUEUE.idFromName('main'));
}

async function verifyTelegramInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const enc = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    'raw',
    enc.encode('WebAppData'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const botKeyBytes = await crypto.subtle.sign('HMAC', secretKey, enc.encode(botToken));
  const botKey = await crypto.subtle.importKey(
    'raw',
    botKeyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', botKey, enc.encode(dataCheckString));
  const computed = [...new Uint8Array(sigBytes)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (computed !== hash) return null;
  const userRaw = params.get('user');
  if (!userRaw) return null;
  try {
    return JSON.parse(userRaw);
  } catch {
    return null;
  }
}

/** Best effort: exhausted KV write limits must not block replies or reminders. */
async function trackUser(env, from) {
  if (!from?.id) return;
  const key = `user:${from.id}`;
  const rec = {
    id: from.id,
    username: from.username || null,
    firstName: from.first_name || '',
    lastName: from.last_name || '',
    seenAt: Date.now(),
  };
  try {
    const known = await env.REMINDERS_KV.get(key, 'json');
    if (known && rec.seenAt - known.seenAt < USER_REFRESH_MS) return;
    await env.REMINDERS_KV.put(key, JSON.stringify(rec));
  } catch (err) {
    console.error('trackUser failed:', err);
  }
}

async function startBugFlow(env, chatId, userId) {
  await env.REMINDERS_KV.put(`bugstate:${userId}`, 'awaiting', { expirationTtl: 900 });
  await sendTelegramMessage(
    env.BOT_TOKEN,
    chatId,
    `🐞 <b>Повідомити про помилку або ідею</b>\n\nОпишіть проблему одним повідомленням (можна прикріпити скриншот або фото).\nЩоб скасувати — натисніть /cancel.`,
    {
      reply_markup: {
        inline_keyboard: [[{ text: 'Скасувати', callback_data: 'bug_cancel' }]],
      },
    }
  );
}

async function handleWebhookUpdate(update, env) {
  const adminId = String(env.ADMIN_CHAT_ID || '');

  // Handle inline button presses
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat?.id;
    const userId = cq.from?.id;
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
    if (!chatId || !userId) return;
    await trackUser(env, cq.from);

    if (cq.data === 'bug_start') {
      await startBugFlow(env, chatId, userId);
    } else if (cq.data === 'bug_cancel') {
      await env.REMINDERS_KV.delete(`bugstate:${userId}`);
      await sendTelegramMessage(env.BOT_TOKEN, chatId, 'Скасовано.');
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.chat?.id || !msg.from?.id) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const isAdmin = adminId && String(userId) === adminId;
  const text = (msg.text || '').trim();

  await trackUser(env, msg.from);

  // 1. /start
  if (text === '/start' || text.startsWith('/start ')) {
    await env.REMINDERS_KV.delete(`bugstate:${userId}`);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `🚇 <b>Вчасно · Метро Харків</b>\n\nПлануйте поїздки за актуальним розкладом, дивіться рух поїздів на схемі та ставте нагадування перед виходом.\n\nЗнайшли помилку чи маєте ідею? Натисніть /bug.`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🚇 Відкрити «Вчасно»', web_app: { url: MINI_APP_URL } }],
            [{ text: '🐞 Повідомити про помилку', callback_data: 'bug_start' }],
          ],
        },
      }
    );
    return;
  }

  // 2. /cancel
  if (text === '/cancel') {
    const hadState = await env.REMINDERS_KV.get(`bugstate:${userId}`);
    await env.REMINDERS_KV.delete(`bugstate:${userId}`);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      hadState ? 'Відправку баг-репорту скасовано.' : 'Немає активної дії для скасування.'
    );
    return;
  }

  // 3. /bug (supports `/bug` or `/bug опис помилки одразу`)
  if (text === '/bug' || text.startsWith('/bug ')) {
    const inlineReport = text.slice(4).trim();
    if (!inlineReport) {
      await startBugFlow(env, chatId, userId);
      return;
    }
    // Immediate single-line bug report
    await env.REMINDERS_KV.delete(`bugstate:${userId}`);
    if (adminId) {
      const senderName = escapeHtml(
        [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || 'Користувач'
      );
      const handle = msg.from.username ? ` (@${escapeHtml(msg.from.username)})` : '';
      await sendTelegramMessage(
        env.BOT_TOKEN,
        adminId,
        `🐞 <b>Новий баг-репорт · Вчасно</b>\nВід: <a href="tg://user?id=${userId}">${senderName}</a>${handle} · <code>${userId}</code>\n\n${escapeHtml(
          inlineReport
        )}\n\n<i>Відповісти:</i> <code>/reply ${userId} текст</code>`
      );
    }
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      '✅ <b>Дякуємо!</b> Ваше повідомлення передано автору проєкту.'
    );
    return;
  }

  // 4. Admin commands
  if (isAdmin && text.startsWith('/test')) {
    const body = text.slice(5).trim() || 'Тестове повідомлення від @vchasno_khmetro_bot ✅';
    await sendTelegramMessage(env.BOT_TOKEN, chatId, body);
    return;
  }

  if (isAdmin && text.startsWith('/reply ')) {
    const m = text.match(/^\/reply\s+(\d+)\s+([\s\S]+)$/);
    if (!m) {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        'Формат: <code>/reply &lt;chat_id&gt; текст повідомлення</code>'
      );
      return;
    }
    const targetId = m[1];
    const replyBody = m[2].trim();
    const res = await sendTelegramMessage(
      env.BOT_TOKEN,
      targetId,
      `💬 <b>Відповідь від автора «Вчасно»:</b>\n\n${escapeHtml(replyBody)}`
    );
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      res.ok
        ? `✅ Надіслано користувачу <code>${targetId}</code>.`
        : `❌ Не вдалося надіслати: ${escapeHtml(res.description || 'помилка')}`
    );
    return;
  }

  if (isAdmin && text === '/stats') {
    const [users, queued] = await Promise.all([
      env.REMINDERS_KV.list({ prefix: 'user:' }),
      getQueue(env).count(),
    ]);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `📊 <b>Статистика «Вчасно»</b>\n• Користувачів у боті: <b>${users.keys.length}</b>\n• Активних нагадувань у черзі: <b>${queued}</b>`
    );
    return;
  }

  if (isAdmin && text.startsWith('/broadcast ')) {
    const body = text.slice(11).trim();
    if (!body) return;
    const users = await env.REMINDERS_KV.list({ prefix: 'user:' });
    let sent = 0;
    let failed = 0;
    for (const k of users.keys) {
      const uid = k.name.slice(5);
      const r = await sendTelegramMessage(env.BOT_TOKEN, uid, escapeHtml(body));
      if (r.ok) sent++;
      else failed++;
    }
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `📣 Розсилку завершено: доставлено <b>${sent}</b>, помилок <b>${failed}</b>.`
    );
    return;
  }

  // 5. Check if user is currently submitting a bug report (supports text, photos, screenshots, videos, docs!)
  const bugState = await env.REMINDERS_KV.get(`bugstate:${userId}`);
  if (bugState === 'awaiting') {
    await env.REMINDERS_KV.delete(`bugstate:${userId}`);

    if (adminId) {
      const senderName = escapeHtml(
        [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || 'Користувач'
      );
      const handle = msg.from.username ? ` (@${escapeHtml(msg.from.username)})` : '';
      const bodyText = msg.text || msg.caption || '';

      await sendTelegramMessage(
        env.BOT_TOKEN,
        adminId,
        `🐞 <b>Новий баг-репорт · Вчасно</b>\nВід: <a href="tg://user?id=${userId}">${senderName}</a>${handle} · <code>${userId}</code>${
          bodyText ? `\n\n${escapeHtml(bodyText)}` : ''
        }\n\n<i>Відповісти:</i> <code>/reply ${userId} текст</code>`
      );

      // If user attached a screenshot/photo/video/document, copy it right below the header
      if (msg.photo || msg.document || msg.video || msg.voice) {
        await tgApi(env.BOT_TOKEN, 'copyMessage', {
          chat_id: adminId,
          from_chat_id: chatId,
          message_id: msg.message_id,
        });
      }
    }

    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      '✅ <b>Дякуємо!</b> Ваше повідомлення передано автору проєкту.'
    );
    return;
  }

  // Fallback for random messages in chat
  await sendTelegramMessage(
    env.BOT_TOKEN,
    chatId,
    'Щоб спланувати поїздку, відкрийте мінідодаток кнопкою нижче. Якщо хочете повідомити про помилку — натисніть /bug.',
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🚇 Відкрити «Вчасно»', web_app: { url: MINI_APP_URL } }],
          [{ text: '🐞 Повідомити про помилку', callback_data: 'bug_start' }],
        ],
      },
    }
  );
}

async function createReminder(body, user, env) {
  const now = Date.now();
  const mainAtMs = Number(body.mainAtMs);
  const firstAtMs = Number(body.firstAtMs);
  if (!Number.isFinite(mainAtMs) || mainAtMs < now - 30_000) {
    return jsonResponse(400, { ok: false, error: 'in_past' });
  }

  const fromName = String(body.fromName || '');
  const toName = String(body.toName || '');
  const leadMin = Number(body.leadMin) || 15;
  const anchorAtMs = mainAtMs + leadMin * 60_000;
  const record = {
    id: crypto.randomUUID(),
    chatId: user.id,
    tripKey: `${fromName}|${toName}|${anchorAtMs}`,
    fromName,
    toName,
    boardStation: String(body.boardStation || fromName),
    boardTime: String(body.boardTime || ''),
    arriveTime: String(body.arriveTime || ''),
    lobbyCloses: Boolean(body.lobbyCloses),
    leadMin,
    anchorAtMs,
    firstAtMs: firstAtMs > now && firstAtMs < mainAtMs ? firstAtMs : null,
    mainAtMs,
  };

  const queue = getQueue(env);
  if (!(await queue.add(record))) {
    return jsonResponse(429, { ok: false, error: 'too_many' });
  }

  const sent = await sendTelegramMessage(env.BOT_TOKEN, user.id, formatConfirmation(record));
  if (isPermanentFailure(sent)) {
    await queue.remove(record.id, user.id);
    return jsonResponse(409, { ok: false, error: 'cannot_message' });
  }
  return jsonResponse(200, { ok: true, id: record.id });
}

async function handleReminderApi(request, env, action) {
  try {
    const body = await request.json();
    const user = await verifyTelegramInitData(body.initData, env.BOT_TOKEN);
    if (!user?.id) return jsonResponse(401, { ok: false, error: 'invalid_init_data' });

    if (action === 'cancel') {
      await getQueue(env).remove(String(body.id || ''), user.id);
      return jsonResponse(200, { ok: true });
    }

    await trackUser(env, user);
    return await createReminder(body, user, env);
  } catch (err) {
    console.error('Reminder API error:', err);
    return jsonResponse(500, { ok: false, error: 'internal' });
  }
}

function fromLegacyRecord(key, r) {
  return {
    id: key,
    chatId: r.chatId,
    tripKey: key,
    fromName: r.fromName,
    toName: r.toName,
    boardStation: r.fromName,
    boardTime: r.boardTime,
    arriveTime: r.arriveTime,
    lobbyCloses: false,
    leadMin: r.leadMin,
    anchorAtMs: r.mainAtMs + r.leadMin * 60_000,
    firstAtMs: r.firstSent ? null : r.firstAtMs,
    mainAtMs: r.mainAtMs,
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // Telegram Bot Webhook endpoint
    if (request.method === 'POST' && url.pathname === '/webhook') {
      const secretHeader = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (env.WEBHOOK_SECRET && secretHeader !== env.WEBHOOK_SECRET) {
        return new Response('Forbidden', { status: 403 });
      }
      try {
        const update = await request.json();
        await handleWebhookUpdate(update, env);
      } catch (err) {
        console.error('Webhook error:', err);
      }
      return new Response('OK', { status: 200 });
    }

    if (request.method === 'POST' && url.pathname === '/api/reminders') {
      return handleReminderApi(request, env, 'create');
    }
    if (request.method === 'POST' && url.pathname === '/api/reminders/cancel') {
      return handleReminderApi(request, env, 'cancel');
    }

    return new Response('Vchasno Reminder Worker', { status: 200, headers: CORS_HEADERS });
  },

  async scheduled(_event, env) {
    const { keys } = await env.REMINDERS_KV.list({ prefix: 'rem:', limit: LEGACY_BATCH });
    if (keys.length === 0) return;

    const records = [];
    for (const { name } of keys) {
      const legacy = await env.REMINDERS_KV.get(name, 'json');
      if (legacy) records.push(fromLegacyRecord(name, legacy));
    }
    await getQueue(env).importAll(records);
    for (const { name } of keys) await env.REMINDERS_KV.delete(name);
  },
};
