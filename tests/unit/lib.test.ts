import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleData } from '../../src/types';
import { formatKyivClock, kyivNow, kyivTimeToMs } from '../../src/lib/kyivTime';
import { searchStations } from '../../src/lib/stationSearch';
import { computeLiveTrains } from '../../src/lib/liveTrains';
// @ts-ignore plain JS
import { escapeHtml } from '../../worker/telegram.js';
// @ts-ignore plain JS
import { formatConfirmation, formatFirstReminder, formatMainReminder, formatRemindersList } from '../../worker/reminder-text.js';

const data = JSON.parse(readFileSync('public/data/schedule.json', 'utf8')) as ScheduleData;
const all = data.lines.flatMap((l) => l.stations);

describe('Киевское время', () => {
  afterEach(() => vi.useRealTimers());
  const utc = (d: Date, m: number) => new Date(kyivTimeToMs(d, m)).toISOString().slice(0, 16);
  it('зима UTC+2, лето UTC+3', () => {
    expect(utc(new Date(2027, 0, 10), 540)).toBe('2027-01-10T07:00');
    expect(utc(new Date(2027, 6, 10), 540)).toBe('2027-07-10T06:00');
  });
  it('дни перевода часов 28.03 и 31.10.2027', () => {
    expect(utc(new Date(2027, 2, 28), 540)).toBe('2027-03-28T06:00');
    expect(utc(new Date(2027, 9, 31), 540)).toBe('2027-10-31T07:00');
  });
  it('минуты после полуночи и новый год', () => expect(utc(new Date(2026, 11, 31), 1445)).toBe('2026-12-31T22:05'));
  it('kyivNow отдаёт киевские часы', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T22:30:00Z') });
    const d = kyivNow();
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2027, 0, 1, 0, 30]);
    expect(formatKyivClock(Date.now())).toBe('00:30');
  });
});

describe('Поиск станций', () => {
  it('каждая станция находится по полному названию первой', () => { for (const s of all) expect(searchStations(all, s.name)[0].id).toBe(s.id); });
  it.each([['научка', 'naukova'], ['ХТЗ', 'traktornyi-zavod'], ['  БАРАБАШОВА ', 'akademika-barabashova'], ['героев труда', 'saltivska'], ['пушкинская', 'yaroslava-mudroho'], ['levada', 'levada'], ['23', '23-serpnia']])('%s', (q, id) =>
    expect(searchStations(all, q)[0].id).toBe(id));
  it('пустой запрос: все; мусор: ничего; regex-символы не ломают', () => {
    expect(searchStations(all, '')).toHaveLength(30);
    expect(searchStations(all, 'zzzz')).toHaveLength(0);
    expect(searchStations(all, '(*[\\')).toHaveLength(0);
  });
});

describe('Live-поезда', () => {
  it('за сутки: нет NaN и дублей ключей, ночью пусто, днём есть', () => {
    for (const day of [26, 28]) for (let m = 0; m < 1440; m += 3) {
      const t = computeLiveTrains(data, new Date(2026, 11, day, 0, m, 17));
      for (const x of t) if (![x.x, x.y, x.angleDeg, x.opacity].every(Number.isFinite)) throw new Error('NaN ' + m);
      if (new Set(t.map((x) => x.key)).size !== t.length) throw new Error('дубль ключа ' + m);
      if (m < 290) expect(t).toHaveLength(0);
      if (m > 480 && m < 1200) expect(t.length).toBeGreaterThan(0);
    }
  });
});

describe('Тексты бота', () => {
  const r = { id: 'x', fromName: 'Історичний музей', toName: 'Наукова', boardStation: 'Історичний музей', boardTime: '09:10', arriveTime: '09:30', lobbyCloses: false, leadMin: 15, firstAtMs: null as number | null, mainAtMs: Date.UTC(2026, 11, 28, 6, 55), anchorAtMs: Date.UTC(2026, 11, 28, 7, 10) };
  it('escapeHtml', () => { expect(escapeHtml('<a>&"')).toBe('&lt;a&gt;&amp;"'); expect(escapeHtml(null)).toBe(''); });
  it('обычная поездка', () => { expect(formatConfirmation(r)).toContain('08:55'); expect(formatMainReminder(r)).toContain('за 15 хв до посадки'); });
  it('закрытие входа и переход', () => {
    expect(formatMainReminder({ ...r, lobbyCloses: true })).toContain('до закриття входу');
    expect(formatFirstReminder({ ...r, boardStation: 'Майдан Конституції' })).toContain('Перейдіть зі станції');
  });
  it('список: callback_data не длиннее 64 байт', () => {
    const { buttons } = formatRemindersList([{ ...r, id: crypto.randomUUID() }]);
    expect(Buffer.byteLength(buttons[0][0].callback_data)).toBeLessThanOrEqual(64);
  });
});

describe('Клиент API нагадувань', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
    vi.stubGlobal('window', { Telegram: { WebApp: { initData: 'signed', requestWriteAccess: (cb: (g: boolean) => void) => cb(true) } } });
  });
  afterEach(() => vi.unstubAllGlobals());
  const req = {} as never;
  const lib = () => import('../../src/lib/reminders');
  const answer = (...r: object[]) => { const f = vi.fn(async () => ({ json: async () => r.shift() })); vi.stubGlobal('fetch', f); return f; };
  it('cannot_message: просит разрешение и повторяет один раз', async () => {
    const f = answer({ error: 'cannot_message' }, { ok: true, id: '1' });
    expect(await (await lib()).createReminder(req)).toEqual({ ok: true, id: '1' });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('сеть недоступна: unavailable', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(await (await lib()).createReminder(req)).toEqual({ ok: false, error: 'unavailable' });
  });
  it('повреждённое хранилище и прошедшие записи', async () => {
    const l = await lib();
    store.vchasno_reminders = '{oops'; expect(l.loadReminders()).toEqual([]);
    store.vchasno_reminders = 'null'; expect(l.loadReminders()).toEqual([]);
    store.vchasno_reminders = JSON.stringify([{ mainAtMs: 1 }, { mainAtMs: Date.now() + 1e6 }]); expect(l.loadReminders()).toHaveLength(1);
  });
});
