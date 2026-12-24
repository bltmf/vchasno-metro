/**
 * Cloudflare Worker for @vchasno_khmetro_bot:
 *  - POST /api/reminders  -> schedule single or double (+5 min) trip reminders from Mini App
 *  - POST /webhook        -> Telegram bot webhook (/start, /bug report flow, admin /reply /test /stats /broadcast)
 *  - Cron (* * * * *)     -> deliver due trip reminders in Telegram chat 24/7
 *
 * Secrets (stored securely via `wrangler secret put`, NEVER in Git):
 *  - BOT_TOKEN
 *  - WEBHOOK_SECRET
 *  - ADMIN_CHAT_ID
 */

const MINI_APP_URL = 'https://bltmf.github.io/vchasno-metro/';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatKyivClock(ms) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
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

async function tgApi(botToken, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({ ok: false }));
}

async function sendTelegramMessage(botToken, chatId, text, extra = {}) {
  return tgApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...extra,
  });
}

async function trackUser(env, from) {
  if (!from?.id) return;
  const rec = {
    id: from.id,
    username: from.username || null,
    firstName: from.first_name || '',
    lastName: from.last_name || '',
    seenAt: Date.now(),
  };
  await env.REMINDERS_KV.put(`user:${from.id}`, JSON.stringify(rec));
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
    const [users, rems] = await Promise.all([
      env.REMINDERS_KV.list({ prefix: 'user:' }),
      env.REMINDERS_KV.list({ prefix: 'rem:' }),
    ]);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `📊 <b>Статистика «Вчасно»</b>\n• Користувачів у боті: <b>${users.keys.length}</b>\n• Активних нагадувань у черзі: <b>${rems.keys.length}</b>`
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

    // Mini App Trip Reminders API
    if (request.method === 'POST' && url.pathname === '/api/reminders') {
      try {
        const body = await request.json();
        const user = await verifyTelegramInitData(body.initData, env.BOT_TOKEN);
        if (!user?.id) {
          return new Response(JSON.stringify({ ok: false, error: 'Invalid Telegram initData' }), {
            status: 401,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          });
        }

        await trackUser(env, user);

        const now = Date.now();
        const mainAtMs = Number(body.mainAtMs);
        const firstAtMs = body.firstAtMs ? Number(body.firstAtMs) : null;
        if (!Number.isFinite(mainAtMs) || mainAtMs < now - 30_000) {
          return new Response(
            JSON.stringify({ ok: false, error: 'Reminder time is in the past' }),
            {
              status: 400,
              headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
            }
          );
        }

        const id = `${mainAtMs}-${crypto.randomUUID().slice(0, 8)}`;
        const record = {
          id,
          chatId: user.id,
          fromName: String(body.fromName || ''),
          toName: String(body.toName || ''),
          boardTime: String(body.boardTime || ''),
          arriveTime: String(body.arriveTime || ''),
          leadMin: Number(body.leadMin || 15),
          firstAtMs: firstAtMs && firstAtMs > now ? firstAtMs : null,
          firstSent: false,
          mainAtMs,
          mainSent: false,
        };

        await env.REMINDERS_KV.put(`rem:${id}`, JSON.stringify(record), {
          expirationTtl: Math.max(3600, Math.ceil((mainAtMs - now) / 1000) + 7200),
        });

        const mainStr = formatKyivClock(mainAtMs);
        const confirmLines = [
          `✅ <b>Нагадування встановлено</b>`,
          `Маршрут: <b>${escapeHtml(record.fromName)} → ${escapeHtml(
            record.toName
          )}</b> (поїзд о ${escapeHtml(record.boardTime)})`,
        ];
        if (record.firstAtMs) {
          confirmLines.push(`• <b>${formatKyivClock(record.firstAtMs)}</b> — час збиратися (+5 хв)`);
        }
        confirmLines.push(
          `• <b>${mainStr}</b> — час виходити (за ${record.leadMin} хв до посадки)`
        );
        await sendTelegramMessage(env.BOT_TOKEN, user.id, confirmLines.join('\n'));

        return new Response(JSON.stringify({ ok: true, id }), {
          status: 200,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: String(err) }), {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response('Vchasno Reminder Worker', { status: 200, headers: CORS_HEADERS });
  },

  async scheduled(_event, env) {
    const now = Date.now();
    const list = await env.REMINDERS_KV.list({ prefix: 'rem:' });

    for (const key of list.keys) {
      const raw = await env.REMINDERS_KV.get(key.name);
      if (!raw) continue;
      const r = JSON.parse(raw);
      let changed = false;

      if (r.firstAtMs && !r.firstSent && now >= r.firstAtMs) {
        await sendTelegramMessage(
          env.BOT_TOKEN,
          r.chatId,
          `⏰ <b>Час збиратися!</b>\nЧерез 5 хв потрібно виходити на станцію <b>«${escapeHtml(
            r.fromName
          )}»</b>.\nПосадка на платформі о <b>${escapeHtml(r.boardTime)}</b> → «${escapeHtml(
            r.toName
          )}» (прибуття о ${escapeHtml(r.arriveTime)}).`
        );
        r.firstSent = true;
        changed = true;
      }

      if (!r.mainSent && now >= r.mainAtMs) {
        await sendTelegramMessage(
          env.BOT_TOKEN,
          r.chatId,
          `🚇 <b>Час виходити!</b>\nПосадка на платформі <b>«${escapeHtml(
            r.fromName
          )}»</b> о <b>${escapeHtml(r.boardTime)}</b> (за ${
            r.leadMin
          } хв).\nМаршрут: ${escapeHtml(r.fromName)} → ${escapeHtml(
            r.toName
          )} (прибуття о ${escapeHtml(r.arriveTime)}).`
        );
        r.mainSent = true;
        changed = true;
      }

      if (r.mainSent) {
        await env.REMINDERS_KV.delete(key.name);
      } else if (changed) {
        await env.REMINDERS_KV.put(key.name, JSON.stringify(r), { expirationTtl: 7200 });
      }
    }
  },
};
