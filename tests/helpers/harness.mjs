import { createHmac } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';

const here = path.dirname(fileURLToPath(import.meta.url));

// Fake values, valid only inside the local emulator
export const BOT_TOKEN = '100000:TEST_TOKEN_NOT_REAL';
export const WEBHOOK_SECRET = 'test-webhook-secret';
export const ADMIN_ID = 999;

/** Fake Bot API that enforces the Telegram rules the bot can run into. */
export class FakeTelegram {
  calls = [];
  blocked = new Set();
  queue = []; // one-off scripted responses
  nextId = 1000;

  handle(method, p) {
    this.calls.push({ method, p, at: Date.now() });
    if (this.queue.length && method === 'sendMessage') return this.queue.shift();
    const bad = (description) => ({ ok: false, error_code: 400, description });
    if (this.blocked.has(String(p.chat_id)))
      return { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' };
    if (method === 'sendMessage' || method === 'editMessageText') {
      const plain = String(p.text ?? '');
      const visible = plain
        .replace(/<\/?(b|i|code|a)(\s[^<>]*)?>/g, '')
        .replace(/&(lt|gt|amp);/g, '#');
      if (!visible.trim()) return bad('Bad Request: message text is empty');
      if (/[<>]/.test(visible)) return bad("Bad Request: can't parse entities");
      if (visible.length > 4096) return bad('Bad Request: message is too long');
      const isGroup = Number(p.chat_id) < 0;
      const rows = p.reply_markup?.keyboard ?? p.reply_markup?.inline_keyboard ?? [];
      for (const b of rows.flat()) {
        if (b.web_app && isGroup) return bad('Bad Request: BUTTON_TYPE_INVALID');
        if (b.callback_data && Buffer.byteLength(b.callback_data) > 64)
          return bad('Bad Request: BUTTON_DATA_INVALID');
      }
    }
    return { ok: true, result: { message_id: this.nextId++ } };
  }
  to(chatId, method = 'sendMessage') {
    return this.calls.filter((c) => c.method === method && String(c.p.chat_id) === String(chatId));
  }
  texts(chatId) {
    return this.to(chatId).map((c) => c.p.text);
  }
  reset() {
    this.calls = [];
    this.queue = [];
    this.blocked.clear();
  }
}

export async function startWorker({ bindings = {}, port = 0 } = {}) {
  const tg = new FakeTelegram();
  const out = await build({
    entryPoints: [path.join(here, 'worker-entry.js')],
    bundle: true,
    format: 'esm',
    write: false,
    external: ['cloudflare:workers'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({
    port,
    modules: true,
    script: out.outputFiles[0].text,
    compatibilityDate: '2026-12-01',
    kvNamespaces: ['REMINDERS_KV'],
    durableObjects: { REMINDER_QUEUE: { className: 'ReminderQueue', useSQLite: true } },
    bindings: { BOT_TOKEN, WEBHOOK_SECRET, ADMIN_CHAT_ID: String(ADMIN_ID), ...bindings },
    async outboundService(req) {
      const url = new URL(req.url);
      if (url.hostname !== 'api.telegram.org') return new Response('blocked', { status: 599 });
      const res = tg.handle(url.pathname.split('/').pop(), await req.json());
      if (res === 'network') return new Response('<html>502</html>', { status: 502 });
      return Response.json(res, { status: res.ok ? 200 : res.error_code });
    },
  }));
  const base = String(await mf.ready).replace(/\/$/, '');
  const kv = await mf.getKVNamespace('REMINDERS_KV');

  const post = (p, body, headers = {}) =>
    fetch(base + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  let upd = 1;
  let mid = 1;
  const webhook = (update, headers = {}) =>
    post('/webhook', { update_id: upd++, ...update }, {
      'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET,
      ...headers,
    });
  const user = (id, extra = {}) => ({ id, is_bot: false, first_name: `U${id}`, ...extra });
  const message = (id, fields, headers) => {
    const { chat, from, ...rest } = fields;
    return webhook(
      {
        message: {
          message_id: mid++,
          date: Math.floor(Date.now() / 1000),
          chat: chat ?? { id, type: 'private' },
          from: from ?? user(id),
          ...rest,
        },
      },
      headers
    );
  };
  const say = (id, text, headers) => message(id, { text }, headers);
  const press = (id, data, message_id = 5) =>
    webhook({
      callback_query: {
        id: 'cq' + upd,
        from: user(id),
        data,
        message: { message_id, chat: { id, type: 'private' } },
      },
    });
  const api = (body, action = '') => post('/api/reminders' + action, body);
  return { mf, tg, kv, base, post, webhook, message, say, press, api, user };
}

/** Signs initData the way Telegram does (independent of the worker's own implementation). */
export function signInitData(user, { token = BOT_TOKEN, authDate, extra = {} } = {}) {
  const fields = {
    auth_date: String(authDate ?? Math.floor(Date.now() / 1000)),
    query_id: 'AAE_test',
    user: JSON.stringify(user),
    ...extra,
  };
  const check = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', key).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

export function tripBody(id, over = {}) {
  const now = Date.now();
  return {
    initData: signInitData({ id, first_name: `U${id}` }),
    fromName: 'Наукова',
    toName: 'Левада',
    boardStation: 'Наукова',
    boardTime: '09:10',
    arriveTime: '09:32',
    lobbyCloses: false,
    leadMin: 15,
    firstAtMs: now + 55 * 60_000,
    mainAtMs: now + 60 * 60_000,
    ...over,
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await sleep(60);
  }
}
