/**
 * Cloudflare Worker for @vchasno_khmetro_bot:
 *  - POST /api/reminders        -> schedule single or double (+5 min) trip reminders (max 5/user)
 *  - POST /api/reminders/cancel -> cancel a scheduled reminder
 *  - POST /api/reminders/list   -> list active reminders for the authenticated user
 *  - POST /webhook              -> Telegram bot webhook:
 *      - /start, /reminders, /bug (all media + albums + 60s cooldown + ban check), /cancel
 *      - inline cancel under reminder confirmations & list
 *      - admin Reply-to-report forwarding (text & media), /reply, /ban, /unban, /banned, /stats, /broadcast, /test
 *  - ReminderQueue              -> Durable Object (SQLite Free) delivering due reminders by alarm
 *
 * Secrets (stored securely via `wrangler secret put`, NEVER in Git):
 *  - BOT_TOKEN
 *  - WEBHOOK_SECRET
 *  - ADMIN_CHAT_ID
 */

import { ReminderQueue, isPermanentFailure } from './reminder-queue.js';
import { formatConfirmation, formatRemindersList } from './reminder-text.js';
import { escapeHtml, sendTelegramMessage, tgApi } from './telegram.js';

export { ReminderQueue };

const MINI_APP_URL = 'https://bltmf.github.io/vchasno-metro/';
const BOT_DIRECT_APP_URL = 'https://t.me/vchasno_khmetro_bot?startapp';
const BOT_PRIVATE_URL = 'https://t.me/vchasno_khmetro_bot';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const USER_REFRESH_MS = 24 * 60 * 60 * 1000;
const MAX_AUTH_AGE_SEC = 24 * 60 * 60;
const MAX_BROADCAST_BATCH = 40;
const MAX_TG_TEXT_LEN = 3900;
const BUG_COOLDOWN_SEC = 60;
const BUG_MSG_MAP_TTL_SEC = 30 * 24 * 60 * 60; // 30 days for admin Reply mapping
const MAX_REMINDER_HORIZON_MS = 400 * 24 * 60 * 60 * 1000; // ~13 months
const MAX_LEAD_MIN = 120;
const MAX_NAME_LEN = 120;
const MAX_CLOCK_LEN = 20;

const BTN_OPEN_APP = '🚇 Відкрити «Вчасно»';
const BTN_REMINDERS = '🔔 Нагадування';
const BTN_BUG = '🐞 Повідомити про помилку';
const BTN_CANCEL = '❌ Скасувати';
const BTN_ADMIN_STATS = '📊 Статистика';
const BTN_ADMIN_BANNED = '🚫 Заблоковані';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function getQueue(env) {
  return env.REMINDER_QUEUE.get(env.REMINDER_QUEUE.idFromName('main'));
}

async function safeKvPut(env, key, value, options) {
  try {
    await env.REMINDERS_KV.put(key, value, options);
    return true;
  } catch (err) {
    console.error(`KV put failed (${key}):`, err);
    return false;
  }
}

async function safeKvDelete(env, key) {
  try {
    await env.REMINDERS_KV.delete(key);
    return true;
  } catch (err) {
    console.error(`KV delete failed (${key}):`, err);
    return false;
  }
}

async function safeKvGet(env, key, type) {
  try {
    return type ? await env.REMINDERS_KV.get(key, type) : await env.REMINDERS_KV.get(key);
  } catch (err) {
    console.error(`KV get failed (${key}):`, err);
    return null;
  }
}

function hasMediaAttachment(msg) {
  return Boolean(
    msg?.photo ||
      msg?.document ||
      msg?.video ||
      msg?.voice ||
      msg?.animation ||
      msg?.audio ||
      msg?.video_note ||
      msg?.sticker
  );
}

/** Parses `/cmd@botname rest` -> `{ cmd: '/cmd', arg: 'rest' }` or `{ cmd: '', arg: '' }`. */
function parseSlashCommand(text) {
  const m = text.match(/^(\/[a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!m) return { cmd: '', arg: '' };
  return { cmd: m[1].toLowerCase(), arg: (m[2] || '').trim() };
}

async function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== 'string' || !initData || !botToken) return null;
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

  const authDate = Number(params.get('auth_date'));
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !Number.isFinite(authDate) ||
    authDate <= 0 ||
    nowSec - authDate > MAX_AUTH_AGE_SEC ||
    authDate - nowSec > 300
  ) {
    return null;
  }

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
  const known = await safeKvGet(env, key, 'json');
  if (known && rec.seenAt - known.seenAt < USER_REFRESH_MS) return;
  await safeKvPut(env, key, JSON.stringify(rec));
}

async function listAllKeys(kv, prefix) {
  const keys = [];
  let cursor;
  for (let page = 0; page < 50; page++) {
    const res = await kv.list({ prefix, cursor });
    keys.push(...res.keys);
    if (res.list_complete || !res.cursor) break;
    cursor = res.cursor;
  }
  return keys;
}

function splitEscapedChunks(rawText, maxLen) {
  const chunks = [];
  let current = '';
  for (const ch of String(rawText || '')) {
    const esc = escapeHtml(ch);
    if (current.length + esc.length > maxLen) {
      chunks.push(current);
      current = esc;
    } else {
      current += esc;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function rememberAdminBugMsg(env, adminMsgId, userId) {
  if (!adminMsgId || !userId) return;
  await safeKvPut(env, `bugmsg:${adminMsgId}`, String(userId), {
    expirationTtl: BUG_MSG_MAP_TTL_SEC,
  });
}

async function isBugBanned(env, userId) {
  return Boolean(await safeKvGet(env, `bugban:${userId}`));
}

async function banUserFromBugs(env, userId, meta = {}) {
  const existingUser = await safeKvGet(env, `user:${userId}`, 'json');
  const record = {
    id: String(userId),
    username: meta.username ?? existingUser?.username ?? null,
    firstName: meta.firstName ?? existingUser?.firstName ?? '',
    bannedAt: Date.now(),
  };
  await safeKvPut(env, `bugban:${userId}`, JSON.stringify(record));
  await safeKvDelete(env, `bugstate:${userId}`);
  return record;
}

async function unbanUserFromBugs(env, userId) {
  await safeKvDelete(env, `bugban:${userId}`);
}

async function checkBugEligibility(env, chatId, userId, isAdmin) {
  if (isAdmin) return true;

  if (await isBugBanned(env, userId)) {
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      '🚫 Можливість надсилати баг-репорти для вашого акаунту обмежена.'
    );
    return false;
  }

  const cooldown = await safeKvGet(env, `bugcool:${userId}`);
  if (cooldown) {
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      '⏳ Зачекайте хвилину перед відправкою наступного повідомлення.'
    );
    return false;
  }

  return true;
}

async function setBugCooldown(env, userId, isAdmin) {
  if (isAdmin) return;
  await safeKvPut(env, `bugcool:${userId}`, '1', { expirationTtl: BUG_COOLDOWN_SEC });
}

function bugAdminMarkup(userId, banned = false) {
  return {
    inline_keyboard: [
      [
        banned
          ? { text: '✅ Розблокувати /bug', callback_data: `bug_unban:${userId}` }
          : { text: '🚫 Заблокувати /bug', callback_data: `bug_ban:${userId}` },
      ],
    ],
  };
}

async function forwardBugReportToAdmin(env, adminId, msg, bodyText) {
  if (!adminId) return true;
  const userId = msg.from.id;
  const senderName = escapeHtml(
    [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || 'Користувач'
  );
  const handle = msg.from.username ? ` (@${escapeHtml(msg.from.username)})` : '';
  const header = `🐞 <b>Новий баг-репорт · Вчасно</b>\nВід: <a href="tg://user?id=${userId}">${senderName}</a>${handle} · <code>${userId}</code>`;
  const footer = `\n\n<i>Відповісти: просто зробіть Reply на це повідомлення.</i>`;

  const maxFirstBody = Math.max(500, MAX_TG_TEXT_LEN - header.length - footer.length - 8);
  const chunks = bodyText ? splitEscapedChunks(bodyText, maxFirstBody) : [''];

  const firstMsg = `${header}${chunks[0] ? `\n\n${chunks[0]}` : ''}${
    chunks.length === 1 ? footer : ''
  }`;
  const firstRes = await sendTelegramMessage(env.BOT_TOKEN, adminId, firstMsg, {
    reply_markup: chunks.length === 1 ? bugAdminMarkup(userId, false) : undefined,
  });
  if (!firstRes.ok) return false;
  await rememberAdminBugMsg(env, firstRes.result?.message_id, userId);

  for (let i = 1; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    const partRes = await sendTelegramMessage(
      env.BOT_TOKEN,
      adminId,
      `${chunks[i]}${isLast ? footer : ''}`,
      isLast ? { reply_markup: bugAdminMarkup(userId, false) } : {}
    );
    if (!partRes.ok) return false;
    await rememberAdminBugMsg(env, partRes.result?.message_id, userId);
  }

  if (hasMediaAttachment(msg)) {
    const copyRes = await tgApi(env.BOT_TOKEN, 'copyMessage', {
      chat_id: adminId,
      from_chat_id: msg.chat.id,
      message_id: msg.message_id,
    });
    if (!copyRes.ok) return false;
    await rememberAdminBugMsg(env, copyRes.result?.message_id, userId);
  }

  return true;
}

/**
 * Persistent reply keyboard under the input bar.
 * Note: deliberately does NOT use `web_app` button here because Telegram passes empty `initData`
 * for reply-keyboard Web Apps — tapping BTN_OPEN_APP sends an inline `web_app` button instead.
 */
function mainReplyKeyboard(isAdmin = false) {
  const keyboard = [
    [{ text: BTN_OPEN_APP }],
    [{ text: BTN_REMINDERS }, { text: BTN_BUG }],
  ];
  if (isAdmin) {
    keyboard.push([{ text: BTN_ADMIN_STATS }, { text: BTN_ADMIN_BANNED }]);
  }
  return {
    keyboard,
    resize_keyboard: true,
    is_persistent: true,
  };
}

function cancelReplyKeyboard() {
  return {
    keyboard: [[{ text: BTN_CANCEL }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

async function startBugFlow(env, chatId, userId, isAdmin) {
  if (!(await checkBugEligibility(env, chatId, userId, isAdmin))) return;
  const stored = await safeKvPut(env, `bugstate:${userId}`, 'awaiting', { expirationTtl: 900 });
  if (!stored) {
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `🐞 Щоб повідомити про помилку, надішліть її одним повідомленням у форматі:\n<code>/bug опис проблеми</code>`,
      { reply_markup: mainReplyKeyboard(isAdmin) }
    );
    return;
  }
  await sendTelegramMessage(
    env.BOT_TOKEN,
    chatId,
    `🐞 <b>Повідомити про помилку або ідею</b>\n\nОпишіть проблему одним повідомленням (можна прикріпити фото, альбом або інше вкладення).\nЩоб скасувати — натисніть «${BTN_CANCEL}» або /cancel.`,
    {
      reply_markup: cancelReplyKeyboard(),
    }
  );
}

async function sendRemindersOverview(env, chatId, userId) {
  const active = await getQueue(env).listForChat(userId);
  const { text, buttons } = formatRemindersList(active);
  const keyboard =
    buttons.length > 0
      ? buttons
      : [[{ text: BTN_OPEN_APP, web_app: { url: MINI_APP_URL } }]];
  await sendTelegramMessage(env.BOT_TOKEN, chatId, text, {
    reply_markup: { inline_keyboard: keyboard },
  });
}

async function handleCallbackQuery(cq, env, adminId) {
  const chatId = cq.message?.chat?.id;
  const msgId = cq.message?.message_id;
  const userId = cq.from?.id;
  const isAdmin = adminId && String(userId) === adminId;
  const data = cq.data || '';

  if (!chatId || !userId) {
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }
  await trackUser(env, cq.from);

  // Cancel reminder directly from confirmation message
  if (data.startsWith('rem_cancel:')) {
    const id = data.slice('rem_cancel:'.length);
    const removed = await getQueue(env).remove(id, userId);
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', {
      callback_query_id: cq.id,
      text: removed ? 'Нагадування скасовано' : 'Нагадування вже не активне',
    });
    if (msgId) {
      await tgApi(env.BOT_TOKEN, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: removed
          ? '❌ <b>Нагадування скасовано.</b>'
          : 'ℹ️ <b>Це нагадування вже було скасовано або надіслано.</b>',
        parse_mode: 'HTML',
      });
    }
    return;
  }

  // Cancel reminder from /reminders list and refresh the list in-place
  if (data.startsWith('rem_list_cancel:')) {
    const id = data.slice('rem_list_cancel:'.length);
    const removed = await getQueue(env).remove(id, userId);
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', {
      callback_query_id: cq.id,
      text: removed ? 'Нагадування скасовано' : 'Вже скасовано',
    });
    if (msgId) {
      const active = await getQueue(env).listForChat(userId);
      const { text, buttons } = formatRemindersList(active);
      const keyboard =
        buttons.length > 0
          ? buttons
          : [[{ text: BTN_OPEN_APP, web_app: { url: MINI_APP_URL } }]];
      await tgApi(env.BOT_TOKEN, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: keyboard },
      });
    }
    return;
  }

  // Admin inline Ban / Unban on bug report message
  if (isAdmin && data.startsWith('bug_ban:')) {
    const targetId = data.slice('bug_ban:'.length);
    await banUserFromBugs(env, targetId);
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', {
      callback_query_id: cq.id,
      text: `Користувача ${targetId} заблоковано на /bug`,
    });
    if (msgId) {
      await tgApi(env.BOT_TOKEN, 'editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: msgId,
        reply_markup: bugAdminMarkup(targetId, true),
      });
    }
    return;
  }

  if (isAdmin && data.startsWith('bug_unban:')) {
    const targetId = data.slice('bug_unban:'.length);
    await unbanUserFromBugs(env, targetId);
    await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', {
      callback_query_id: cq.id,
      text: `Користувача ${targetId} розблоковано`,
    });
    if (msgId) {
      await tgApi(env.BOT_TOKEN, 'editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: msgId,
        reply_markup: bugAdminMarkup(targetId, false),
      });
    }
    return;
  }

  await tgApi(env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: cq.id });

  if (data === 'bug_start') {
    await startBugFlow(env, chatId, userId, isAdmin);
  } else if (data === 'bug_cancel') {
    await safeKvDelete(env, `bugstate:${userId}`);
    await sendTelegramMessage(env.BOT_TOKEN, chatId, 'Скасовано.', {
      reply_markup: mainReplyKeyboard(isAdmin),
    });
  }
}

async function handleAdminReplyMessage(msg, env) {
  const replyToId = msg.reply_to_message?.message_id;
  if (!replyToId) return false;

  const targetId = await safeKvGet(env, `bugmsg:${replyToId}`);
  if (!targetId) return false;

  const text = (msg.text || '').trim();

  // Allow admin to reply `/ban` or `/unban` directly on a bug report
  if (text === '/ban') {
    await banUserFromBugs(env, targetId);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      msg.chat.id,
      `🚫 Користувача <code>${targetId}</code> заблоковано для баг-репортів.`
    );
    return true;
  }
  if (text === '/unban') {
    await unbanUserFromBugs(env, targetId);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      msg.chat.id,
      `✅ Користувача <code>${targetId}</code> розблоковано для баг-репортів.`
    );
    return true;
  }

  // Forward admin's text or media reply back to the bug reporter
  let res;
  if (hasMediaAttachment(msg)) {
    const captionPrefix = '💬 <b>Відповідь від автора «Вчасно»:</b>';
    const extraCaption = msg.caption ? `\n\n${escapeHtml(msg.caption)}` : '';
    const hdrRes = await sendTelegramMessage(
      env.BOT_TOKEN,
      targetId,
      `${captionPrefix}${extraCaption}`
    );
    res = hdrRes.ok
      ? await tgApi(env.BOT_TOKEN, 'copyMessage', {
          chat_id: targetId,
          from_chat_id: msg.chat.id,
          message_id: msg.message_id,
          caption: '',
        })
      : hdrRes;
  } else if (text) {
    res = await sendTelegramMessage(
      env.BOT_TOKEN,
      targetId,
      `💬 <b>Відповідь від автора «Вчасно»:</b>\n\n${escapeHtml(text)}`
    );
  } else {
    return false;
  }

  await sendTelegramMessage(
    env.BOT_TOKEN,
    msg.chat.id,
    res.ok
      ? `✅ Відповідь надіслано користувачу <code>${targetId}</code>.`
      : `❌ Не вдалося надіслати: ${escapeHtml(res.description || 'користувач заблокував бота')}`
  );
  return true;
}

async function handleWebhookUpdate(update, env) {
  const adminId = String(env.ADMIN_CHAT_ID || '');

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query, env, adminId);
    return;
  }

  const msg = update.message;
  if (!msg || !msg.chat?.id || !msg.from?.id) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const isPrivate = !msg.chat.type || msg.chat.type === 'private';
  const isAdmin = isPrivate && Boolean(adminId && String(userId) === adminId);
  const rawText = (msg.text || msg.caption || '').trim();
  const { cmd, arg } = parseSlashCommand(rawText);

  await trackUser(env, msg.from);

  // Group / supergroup chats: never expose private reminders or use private-only web_app buttons
  if (!isPrivate) {
    if (cmd === '/start') {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        `🚇 <b>Вчасно · Метро Харків</b>\n\nПлануйте поїздки за актуальним розкладом та ставте нагадування у приватному чаті з ботом.`,
        {
          reply_markup: {
            inline_keyboard: [[{ text: BTN_OPEN_APP, url: BOT_DIRECT_APP_URL }]],
          },
        }
      );
      return;
    }
    if (cmd === '/reminders') {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        '🔒 Особисті нагадування доступні лише в приватному чаті з ботом.',
        {
          reply_markup: {
            inline_keyboard: [[{ text: '💬 Перейти до бота', url: BOT_PRIVATE_URL }]],
          },
        }
      );
      return;
    }
    if (cmd === '/bug') {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        '🐞 Щоб повідомити про помилку, напишіть у приватний чат з ботом.',
        {
          reply_markup: {
            inline_keyboard: [[{ text: '💬 Написати боту', url: BOT_PRIVATE_URL }]],
          },
        }
      );
      return;
    }
    return;
  }

  // 0. Admin Reply directly on a forwarded bug report (works for text, media, /ban, /unban)
  if (isAdmin && msg.reply_to_message) {
    const handled = await handleAdminReplyMessage(msg, env);
    if (handled) return;
  }

  // 1. /start
  if (cmd === '/start') {
    await safeKvDelete(env, `bugstate:${userId}`);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `🚇 <b>Вчасно · Метро Харків</b>\n\nПлануйте поїздки за актуальним розкладом, дивіться рух поїздів на схемі та ставте нагадування перед виходом.\n\nКористуйтеся кнопками нижче або кнопкою меню зліва від поля вводу.`,
      {
        reply_markup: mainReplyKeyboard(isAdmin),
      }
    );
    return;
  }

  // 1b. Reply-keyboard "Open App" button -> sends an inline web_app button (which always carries valid initData)
  if (rawText === BTN_OPEN_APP) {
    await safeKvDelete(env, `bugstate:${userId}`);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      'Натисніть кнопку нижче, щоб відкрити планувальник:',
      {
        reply_markup: {
          inline_keyboard: [[{ text: BTN_OPEN_APP, web_app: { url: MINI_APP_URL } }]],
        },
      }
    );
    return;
  }

  // 2. /reminders (or reply keyboard button) — list & cancel active reminders in chat
  if (cmd === '/reminders' || rawText === BTN_REMINDERS) {
    await safeKvDelete(env, `bugstate:${userId}`);
    await sendRemindersOverview(env, chatId, userId);
    return;
  }

  // 3. /cancel (or reply keyboard button)
  if (cmd === '/cancel' || rawText === BTN_CANCEL) {
    const hadState = await safeKvGet(env, `bugstate:${userId}`);
    await safeKvDelete(env, `bugstate:${userId}`);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      hadState ? 'Відправку баг-репорту скасовано.' : 'Немає активної дії для скасування.',
      { reply_markup: mainReplyKeyboard(isAdmin) }
    );
    return;
  }

  // 4. /bug (supports `/bug`, `/bug опис`, photo/media with caption `/bug опис`, or reply button)
  if (cmd === '/bug' || rawText === BTN_BUG) {
    const inlineReport = rawText === BTN_BUG ? '' : arg;
    const hasInlineMedia = hasMediaAttachment(msg);
    if (!inlineReport && !hasInlineMedia) {
      await startBugFlow(env, chatId, userId, isAdmin);
      return;
    }
    if (!(await checkBugEligibility(env, chatId, userId, isAdmin))) return;
    await safeKvDelete(env, `bugstate:${userId}`);
    const delivered = await forwardBugReportToAdmin(env, adminId, msg, inlineReport);
    if (delivered) await setBugCooldown(env, userId, isAdmin);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      delivered
        ? '✅ <b>Дякуємо!</b> Ваше повідомлення передано автору проєкту.'
        : '⚠️ Не вдалося передати повідомлення. Спробуйте ще раз трохи згодом.',
      { reply_markup: mainReplyKeyboard(isAdmin) }
    );
    return;
  }

  // 5. Admin commands
  if (isAdmin && cmd === '/test') {
    const body = arg || 'Тестове повідомлення від @vchasno_khmetro_bot ✅';
    await sendTelegramMessage(env.BOT_TOKEN, chatId, body);
    return;
  }

  if (isAdmin && cmd === '/reply') {
    const m = arg.match(/^(\d+)\s+([\s\S]+)$/);
    if (!m) {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        'Формат: <code>/reply &lt;chat_id&gt; текст повідомлення</code>\nАбо просто зробіть Reply на повідомлення з баг-репортом.'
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

  if (isAdmin && cmd === '/ban') {
    if (!/^\d+$/.test(arg)) {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        'Формат: <code>/ban &lt;user_id&gt;</code> або зробіть Reply <code>/ban</code> на баг-репорт.'
      );
      return;
    }
    await banUserFromBugs(env, arg);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `🚫 Користувача <code>${arg}</code> заблоковано для баг-репортів.`
    );
    return;
  }

  if (isAdmin && cmd === '/unban') {
    if (!/^\d+$/.test(arg)) {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        'Формат: <code>/unban &lt;user_id&gt;</code> або зробіть Reply <code>/unban</code> на баг-репорт.'
      );
      return;
    }
    await unbanUserFromBugs(env, arg);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `✅ Користувача <code>${arg}</code> розблоковано для баг-репортів.`
    );
    return;
  }

  if (isAdmin && (cmd === '/banned' || rawText === BTN_ADMIN_BANNED)) {
    const banKeys = await listAllKeys(env.REMINDERS_KV, 'bugban:');
    if (banKeys.length === 0) {
      await sendTelegramMessage(env.BOT_TOKEN, chatId, 'Список заблокованих порожній.', {
        reply_markup: mainReplyKeyboard(true),
      });
      return;
    }
    const lines = [`🚫 <b>Заблоковані на /bug (${banKeys.length}):</b>`];
    for (const k of banKeys.slice(0, 40)) {
      const uid = k.name.slice(7);
      const rec = await safeKvGet(env, k.name, 'json');
      const tag = rec?.username ? ` (@${escapeHtml(rec.username)})` : '';
      lines.push(`• <code>${uid}</code>${tag} — <code>/unban ${uid}</code>`);
    }
    await sendTelegramMessage(env.BOT_TOKEN, chatId, lines.join('\n'), {
      reply_markup: mainReplyKeyboard(true),
    });
    return;
  }

  if (isAdmin && (cmd === '/stats' || rawText === BTN_ADMIN_STATS)) {
    const [users, bans, queued] = await Promise.all([
      listAllKeys(env.REMINDERS_KV, 'user:'),
      listAllKeys(env.REMINDERS_KV, 'bugban:'),
      getQueue(env).count(),
    ]);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `📊 <b>Статистика «Вчасно»</b>\n• Користувачів у боті: <b>${users.length}</b>\n• Активних нагадувань у черзі: <b>${queued}</b>\n• Заблоковано на /bug: <b>${bans.length}</b>`,
      { reply_markup: mainReplyKeyboard(true) }
    );
    return;
  }

  if (isAdmin && cmd === '/broadcast') {
    let raw = arg;
    let offset = 0;
    const offsetMatch = raw.match(/^--offset=(\d+)\s+([\s\S]+)$/);
    if (offsetMatch) {
      offset = Number(offsetMatch[1]);
      raw = offsetMatch[2].trim();
    }
    if (!raw) return;

    const users = await listAllKeys(env.REMINDERS_KV, 'user:');
    const slice = users.slice(offset, offset + MAX_BROADCAST_BATCH);
    let sent = 0;
    let failed = 0;
    for (const k of slice) {
      const uid = k.name.slice(5);
      const r = await sendTelegramMessage(env.BOT_TOKEN, uid, escapeHtml(raw));
      if (r.ok) sent++;
      else failed++;
    }
    const nextOffset = offset + slice.length;
    const remaining = users.length - nextOffset;
    const tail =
      remaining > 0
        ? `\nЗалишилось: <b>${remaining}</b>. Наступна порція:\n<code>/broadcast --offset=${nextOffset} ${escapeHtml(raw)}</code>`
        : '';
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      `📣 Розсилку (${offset + 1}–${nextOffset} із ${users.length}) завершено: доставлено <b>${sent}</b>, помилок <b>${failed}</b>.${tail}`
    );
    return;
  }

  // 6. User submitting a bug report (supports text, all media types & multi-photo albums atomically)
  const bugState = await safeKvGet(env, `bugstate:${userId}`);
  const isAwaiting = bugState === 'awaiting';

  if (msg.media_group_id) {
    const groupStatus = await getQueue(env).claimBugGroup(
      `${userId}:${msg.media_group_id}`,
      isAwaiting
    );
    if (groupStatus === 'continuation') {
      if (adminId) {
        const copyRes = await tgApi(env.BOT_TOKEN, 'copyMessage', {
          chat_id: adminId,
          from_chat_id: chatId,
          message_id: msg.message_id,
        });
        if (copyRes.ok) {
          await rememberAdminBugMsg(env, copyRes.result?.message_id, userId);
        }
      }
      return;
    }
    if (groupStatus === 'first') {
      await safeKvDelete(env, `bugstate:${userId}`);
      if (!(await checkBugEligibility(env, chatId, userId, isAdmin))) return;
      const bodyText = msg.text || msg.caption || '';
      const delivered = await forwardBugReportToAdmin(env, adminId, msg, bodyText);
      if (delivered) await setBugCooldown(env, userId, isAdmin);
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        delivered
          ? '✅ <b>Дякуємо!</b> Ваше повідомлення передано автору проєкту.'
          : '⚠️ Не вдалося передати повідомлення. Спробуйте ще раз командою /bug.',
        { reply_markup: mainReplyKeyboard(isAdmin) }
      );
      return;
    }
  }

  if (isAwaiting) {
    await safeKvDelete(env, `bugstate:${userId}`);
    if (!(await checkBugEligibility(env, chatId, userId, isAdmin))) return;

    const bodyText = msg.text || msg.caption || '';
    if (!bodyText && !hasMediaAttachment(msg)) {
      await sendTelegramMessage(
        env.BOT_TOKEN,
        chatId,
        '⚠️ Цей тип повідомлення не підтримується. Надішліть текст, фото, відео або документ через /bug.',
        { reply_markup: mainReplyKeyboard(isAdmin) }
      );
      return;
    }

    const delivered = await forwardBugReportToAdmin(env, adminId, msg, bodyText);
    if (delivered) await setBugCooldown(env, userId, isAdmin);
    await sendTelegramMessage(
      env.BOT_TOKEN,
      chatId,
      delivered
        ? '✅ <b>Дякуємо!</b> Ваше повідомлення передано автору проєкту.'
        : '⚠️ Не вдалося передати повідомлення. Спробуйте ще раз командою /bug.',
      { reply_markup: mainReplyKeyboard(isAdmin) }
    );
    return;
  }

  // Fallback for random messages in private chat
  await sendTelegramMessage(
    env.BOT_TOKEN,
    chatId,
    'Щоб спланувати поїздку, відкрийте мінідодаток кнопкою нижче. Активні нагадування — /reminders, повідомити про помилку — /bug.',
    {
      reply_markup: mainReplyKeyboard(isAdmin),
    }
  );
}

async function createReminder(body, user, env) {
  const now = Date.now();
  const mainAtMs = Number(body.mainAtMs);
  if (!Number.isFinite(mainAtMs) || mainAtMs > now + MAX_REMINDER_HORIZON_MS) {
    return jsonResponse(400, { ok: false, error: 'invalid_input' });
  }
  if (mainAtMs < now - 30_000) {
    return jsonResponse(400, { ok: false, error: 'in_past' });
  }

  const rawLead = body.leadMin === undefined || body.leadMin === null ? 15 : Number(body.leadMin);
  if (!Number.isInteger(rawLead) || rawLead < 1 || rawLead > MAX_LEAD_MIN) {
    return jsonResponse(400, { ok: false, error: 'invalid_input' });
  }
  const leadMin = rawLead;

  const fromName = String(body.fromName || '').trim();
  const toName = String(body.toName || '').trim();
  const boardStation = String(body.boardStation || fromName).trim();
  const boardTime = String(body.boardTime || '').trim();
  const arriveTime = String(body.arriveTime || '').trim();

  if (
    fromName.length > MAX_NAME_LEN ||
    toName.length > MAX_NAME_LEN ||
    boardStation.length > MAX_NAME_LEN ||
    boardTime.length > MAX_CLOCK_LEN ||
    arriveTime.length > MAX_CLOCK_LEN
  ) {
    return jsonResponse(400, { ok: false, error: 'invalid_input' });
  }

  const firstAtMsRaw =
    body.firstAtMs === null || body.firstAtMs === undefined ? null : Number(body.firstAtMs);
  const firstAtMs =
    firstAtMsRaw !== null && Number.isFinite(firstAtMsRaw) && firstAtMsRaw > now && firstAtMsRaw < mainAtMs
      ? Math.round(firstAtMsRaw)
      : null;

  const roundedMainAtMs = Math.round(mainAtMs);
  const anchorAtMs = roundedMainAtMs + leadMin * 60_000;
  const record = {
    id: crypto.randomUUID(),
    chatId: user.id,
    tripKey: `${fromName}|${toName}|${anchorAtMs}`,
    fromName,
    toName,
    boardStation,
    boardTime,
    arriveTime,
    lobbyCloses: Boolean(body.lobbyCloses),
    leadMin,
    anchorAtMs,
    firstAtMs,
    mainAtMs: roundedMainAtMs,
  };

  const queue = getQueue(env);
  if (!(await queue.add(record))) {
    return jsonResponse(429, { ok: false, error: 'too_many' });
  }

  const sent = await sendTelegramMessage(env.BOT_TOKEN, user.id, formatConfirmation(record), {
    reply_markup: {
      inline_keyboard: [
        [{ text: '❌ Скасувати нагадування', callback_data: `rem_cancel:${record.id}` }],
      ],
    },
  });
  if (isPermanentFailure(sent)) {
    await queue.remove(record.id, user.id);
    return jsonResponse(409, { ok: false, error: 'cannot_message' });
  }
  return jsonResponse(200, { ok: true, id: record.id });
}

async function handleReminderApi(request, env, action) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { ok: false, error: 'invalid_json' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse(400, { ok: false, error: 'invalid_json' });
  }

  try {
    const user = await verifyTelegramInitData(body.initData, env.BOT_TOKEN);
    if (!user?.id) return jsonResponse(401, { ok: false, error: 'invalid_init_data' });

    if (action === 'cancel') {
      await getQueue(env).remove(String(body.id || ''), user.id);
      return jsonResponse(200, { ok: true });
    }

    if (action === 'list') {
      const reminders = await getQueue(env).listForChat(user.id);
      return jsonResponse(200, { ok: true, reminders });
    }

    await trackUser(env, user);
    return await createReminder(body, user, env);
  } catch (err) {
    console.error('Reminder API error:', err);
    return jsonResponse(500, { ok: false, error: 'internal' });
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // Telegram Bot Webhook endpoint (fail-closed if WEBHOOK_SECRET is missing)
    if (request.method === 'POST' && url.pathname === '/webhook') {
      const secretHeader = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (!env.WEBHOOK_SECRET || secretHeader !== env.WEBHOOK_SECRET) {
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
    if (request.method === 'POST' && url.pathname === '/api/reminders/list') {
      return handleReminderApi(request, env, 'list');
    }

    return new Response('Vchasno Reminder Worker', { status: 200, headers: CORS_HEADERS });
  },
};
