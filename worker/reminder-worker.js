/**
 * Cloudflare Worker for @vchasno_khmetro_bot scheduled trip reminders.
 * Free tier: 100,000 requests/day + Cron trigger every minute + KV storage.
 *
 * Setup:
 *   cd worker
 *   npx wrangler kv namespace create REMINDERS_KV
 *   (paste namespace id into wrangler.toml)
 *   npx wrangler secret put BOT_TOKEN
 *   npx wrangler deploy
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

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

function formatKyivClock(ms) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

async function sendTelegramMessage(botToken, chatId, text) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    }),
  });
  return res.ok;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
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

        const now = Date.now();
        const mainAtMs = Number(body.mainAtMs);
        const firstAtMs = body.firstAtMs ? Number(body.firstAtMs) : null;
        if (!Number.isFinite(mainAtMs) || mainAtMs < now - 30_000) {
          return new Response(JSON.stringify({ ok: false, error: 'Reminder time is in the past' }), {
            status: 400,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          });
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

        // Instant confirmation message in Telegram chat (in Kyiv time)
        const mainStr = formatKyivClock(mainAtMs);
        const confirmLines = [
          `✅ <b>Нагадування встановлено</b>`,
          `Маршрут: <b>${record.fromName} → ${record.toName}</b> (поїзд о ${record.boardTime})`,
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
          `⏰ <b>Час збиратися!</b>\nЧерез 5 хв потрібно виходити на станцію <b>«${r.fromName}»</b>.\nПосадка на платформі о <b>${r.boardTime}</b> → «${r.toName}» (прибуття о ${r.arriveTime}).`
        );
        r.firstSent = true;
        changed = true;
      }

      if (!r.mainSent && now >= r.mainAtMs) {
        await sendTelegramMessage(
          env.BOT_TOKEN,
          r.chatId,
          `🚇 <b>Час виходити!</b>\nПосадка на платформі <b>«${r.fromName}»</b> о <b>${r.boardTime}</b> (за ${r.leadMin} хв).\nМаршрут: ${r.fromName} → ${r.toName} (прибуття о ${r.arriveTime}).`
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
