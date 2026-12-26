import { DurableObject } from 'cloudflare:workers';
import { sendTelegramMessage } from './telegram.js';
import { formatFirstReminder, formatMainReminder } from './reminder-text.js';

// Workers Free allows 50 outgoing requests per invocation
const BATCH_SIZE = 40;
const RETRY_DELAY_MS = 20_000;
const MAX_ACTIVE_PER_CHAT = 5;

/** Telegram will never accept this chat: bot blocked, not started or chat deleted. */
export function isPermanentFailure(res) {
  return res.error_code === 400 || res.error_code === 403;
}

/** Single strongly consistent queue: one alarm is always set to the nearest reminder. */
export class ReminderQueue extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.bugGroups = new Map();
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        chat_id INTEGER NOT NULL,
        trip_key TEXT NOT NULL,
        next_at INTEGER NOT NULL,
        payload TEXT NOT NULL,
        UNIQUE (chat_id, trip_key)
      );
      CREATE INDEX IF NOT EXISTS reminders_next_at ON reminders (next_at);
    `);
  }

  /** Stores a reminder, replacing the previous one for the same trip. Returns false when the chat is over its limit. */
  async add(record) {
    const { others } = this.sql
      .exec(
        'SELECT COUNT(*) AS others FROM reminders WHERE chat_id = ? AND trip_key <> ?',
        record.chatId,
        record.tripKey
      )
      .one();
    if (others >= MAX_ACTIVE_PER_CHAT) return false;
    this.insert(record);
    await this.scheduleNext();
    return true;
  }

  async remove(id, chatId) {
    const existed =
      this.sql
        .exec('SELECT 1 AS ok FROM reminders WHERE id = ? AND chat_id = ?', id, chatId)
        .toArray().length > 0;
    this.sql.exec('DELETE FROM reminders WHERE id = ? AND chat_id = ?', id, chatId);
    await this.scheduleNext();
    return existed;
  }

  listForChat(chatId) {
    const now = Date.now();
    const rows = this.sql
      .exec('SELECT id, payload FROM reminders WHERE chat_id = ? ORDER BY next_at ASC', chatId)
      .toArray();
    const result = [];
    for (const { id, payload } of rows) {
      try {
        const rec = JSON.parse(payload);
        if (
          !Number.isFinite(rec.mainAtMs) ||
          !Number.isFinite(rec.anchorAtMs) ||
          Math.abs(rec.mainAtMs) > 8.64e15 ||
          Math.abs(rec.anchorAtMs) > 8.64e15
        ) {
          this.delete(id);
          continue;
        }
        if (rec.anchorAtMs > now) result.push(rec);
      } catch {
        this.delete(id);
      }
    }
    return result;
  }

  count() {
    return this.sql.exec('SELECT COUNT(*) AS n FROM reminders').one().n;
  }

  /** Strongly consistent lock for parallel Telegram webhook updates belonging to one album (media_group_id). */
  claimBugGroup(groupKey, isAwaiting) {
    const now = Date.now();
    for (const [k, exp] of this.bugGroups) {
      if (exp <= now) this.bugGroups.delete(k);
    }
    if (this.bugGroups.has(groupKey)) return 'continuation';
    if (!isAwaiting) return 'none';
    this.bugGroups.set(groupKey, now + 90_000);
    return 'first';
  }

  insert(record) {
    this.sql.exec(
      'INSERT OR REPLACE INTO reminders (id, chat_id, trip_key, next_at, payload) VALUES (?, ?, ?, ?, ?)',
      record.id,
      record.chatId,
      record.tripKey,
      record.firstAtMs ?? record.mainAtMs,
      JSON.stringify(record)
    );
  }

  async scheduleNext() {
    const { next } = this.sql.exec('SELECT MIN(next_at) AS next FROM reminders').one();
    if (next === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const clamped = Number.isFinite(next) ? Math.min(Math.max(next, Date.now()), 8.64e15) : Date.now() + 1000;
    await this.ctx.storage.setAlarm(clamped);
  }

  async alarm() {
    const due = this.sql
      .exec(
        'SELECT id, payload FROM reminders WHERE next_at <= ? ORDER BY next_at LIMIT ?',
        Date.now(),
        BATCH_SIZE
      )
      .toArray();
    for (const { id, payload } of due) {
      try {
        await this.deliver(JSON.parse(payload));
      } catch (err) {
        console.error('Dropping corrupted reminder record:', id, err);
        this.delete(id);
      }
    }
    await this.scheduleNext();
  }

  async deliver(record) {
    const now = Date.now();
    if (!Number.isFinite(record.anchorAtMs) || !Number.isFinite(record.mainAtMs) || now >= record.anchorAtMs) {
      this.delete(record.id);
      return;
    }

    const isFirst = record.firstAtMs !== null && now < record.mainAtMs;
    const res = await sendTelegramMessage(
      this.env.BOT_TOKEN,
      record.chatId,
      isFirst ? formatFirstReminder(record) : formatMainReminder(record)
    );

    if (res.ok) {
      if (isFirst) this.moveTo(record.id, record.mainAtMs);
      else this.delete(record.id);
    } else if (isPermanentFailure(res)) {
      this.delete(record.id);
    } else {
      const delayMs = Math.max(RETRY_DELAY_MS, (res.parameters?.retry_after ?? 0) * 1000);
      const retryAt = Date.now() + delayMs;
      this.moveTo(record.id, isFirst ? Math.min(retryAt, record.mainAtMs) : retryAt);
    }
  }

  delete(id) {
    this.sql.exec('DELETE FROM reminders WHERE id = ?', id);
  }

  moveTo(id, nextAt) {
    this.sql.exec('UPDATE reminders SET next_at = ? WHERE id = ?', nextAt, id);
  }
}
