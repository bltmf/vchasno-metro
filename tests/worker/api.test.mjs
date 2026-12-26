import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signInitData, startWorker, tripBody, until, sleep } from '../helpers/harness.mjs';

let w;
beforeAll(async () => { w = await startWorker(); });
afterAll(() => w.mf.dispose());
beforeEach(() => w.tg.reset());
const create = async (id, over) => {
  const r = await w.api(tripBody(id, over));
  return { status: r.status, body: await r.json() };
};
const list = async (id) => { w.tg.reset(); await w.say(id, '/reminders'); return w.tg.texts(id)[0]; };

describe('HTTP', () => {
  it('OPTIONS отдаёт CORS', async () => {
    const r = await fetch(w.base + '/api/reminders', { method: 'OPTIONS' });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-methods')).toContain('POST');
  });
  it('GET на API ничего не создаёт', async () => {
    await fetch(w.base + '/api/reminders');
    expect(w.tg.calls).toHaveLength(0);
  });
  it.each([['битый JSON', '{'], ['пустое тело', ''], ['null', 'null']])('[BUG-11] %s: ответ 4xx, а не 500', async (_n, b) => {
    const s = (await w.post('/api/reminders', b)).status;
    expect(s).toBeGreaterThanOrEqual(400);
    expect(s).toBeLessThan(500);
  });
});

describe('Создание', () => {
  it('создаёт и шлёт подтверждение с кнопкой отмены', async () => {
    const { status, body } = await create(100);
    expect(status).toBe(200);
    const m = w.tg.to(100)[0].p;
    expect(m.text).toContain('Нагадування встановлено');
    expect(m.reply_markup.inline_keyboard[0][0].callback_data).toBe(`rem_cancel:${body.id}`);
  });
  it('прошедшее время: 400 in_past', async () =>
    expect(await create(101, { mainAtMs: Date.now() - 60_000 })).toMatchObject({ status: 400, body: { error: 'in_past' } }));
  it.each([['строка', 'abc'], ['отсутствует', undefined], ['объект', {}]])('mainAtMs %s: 400', async (_n, mainAtMs) =>
    expect((await create(101, { mainAtMs })).status).toBe(400));
  it('первое нагадування позже основного отбрасывается', async () => {
    await create(102, { firstAtMs: Date.now() + 2 * 3600_000 });
    expect(w.tg.texts(102)[0]).not.toContain('час збиратися');
  });
  it('шестое нагадування: 429 too_many, после отмены снова можно', async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await create(103, { toName: 'S' + i })).body.id);
    expect(await create(103, { toName: 'S6' })).toMatchObject({ status: 429, body: { error: 'too_many' } });
    await w.api({ initData: signInitData({ id: 103 }), id: ids[0] }, '/cancel');
    expect((await create(103, { toName: 'S6' })).status).toBe(200);
  });
  it('10 параллельных запросов не обходят лимит 5', async () => {
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => create(104, { toName: 'P' + i })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(5);
  });
  it('изменение интервала той же поездки заменяет запись', async () => {
    const anchor = Date.now() + 2 * 3600_000;
    await create(105, { leadMin: 15, mainAtMs: anchor - 15 * 60_000 });
    await create(105, { leadMin: 30, mainAtMs: anchor - 30 * 60_000 });
    expect(await list(105)).toContain('(1/5)');
  });
  it('бот заблокирован: 409 и запись удалена', async () => {
    w.tg.blocked.add('106');
    expect(await create(106)).toMatchObject({ status: 409, body: { error: 'cannot_message' } });
    w.tg.blocked.clear();
    expect(await list(106)).toContain('немає');
  });
  it('временный сбой Telegram не теряет нагадування', async () => {
    w.tg.queue.push('network');
    expect((await create(107)).status).toBe(200);
    expect(await list(107)).toContain('(1/5)');
  });
  it('повторная отмена и неизвестный id безопасны', async () => {
    const { body } = await create(108);
    const c = (id) => w.api({ initData: signInitData({ id: 108 }), id }, '/cancel').then((r) => r.status);
    expect([await c(body.id), await c(body.id), await c('nope'), await c(undefined)]).toEqual([200, 200, 200, 200]);
  });
});

describe('Недопустимые значения', () => {
  it('[BUG-05] mainAtMs за пределами дат: 400, а не 500', async () =>
    expect((await create(110, { mainAtMs: 9e15 })).status).toBe(400));
  it('[BUG-05] после такого запроса /reminders продолжает отвечать', async () => {
    await create(111, { mainAtMs: 9e15 });
    expect(await list(111)).toBeDefined();
  });
  it('[BUG-05] mainAtMs больше 64-битного целого: 400, а не 500', async () =>
    expect((await create(112, { mainAtMs: 1e300 })).status).toBe(400));
  it.each([-60, 100000])('[BUG-05] leadMin=%s вне диапазона 1-120: 400', async (leadMin) =>
    expect((await create(113, { leadMin })).status).toBe(400));
  it('слишком длинное название: запись не остаётся в очереди', async () => {
    expect((await create(114, { fromName: 'я'.repeat(5000) })).status).not.toBe(200);
    expect(await list(114)).toContain('немає');
  });
});

describe('Доставка (настоящий alarm)', () => {
  it('двойное нагадування: сначала «збиратися», затем «виходити», потом очередь пуста', async () => {
    const n = Date.now();
    await create(120, { firstAtMs: n + 1200, mainAtMs: n + 2800 });
    await until(() => w.tg.texts(120).length === 3);
    const c = w.tg.to(120);
    expect(c.map((x) => x.p.text.split('\n')[0].replace(/<.*?>/g, ''))).toEqual(['✅ Нагадування встановлено', '⏰ Час збиратися!', expect.stringContaining('🚇 Час виходити!')]);
    expect(c[1].at - (n + 1200)).toBeLessThan(1500);
    expect(c[1].at).toBeGreaterThanOrEqual(n + 1200);
    expect(c[2].at - (n + 2800)).toBeLessThan(1500);
    expect(await list(120)).toContain('немає');
  });
  it('отменённое нагадування не приходит', async () => {
    const { body } = await create(121, { firstAtMs: null, mainAtMs: Date.now() + 1500 });
    await w.press(121, `rem_cancel:${body.id}`);
    w.tg.reset();
    await sleep(2500);
    expect(w.tg.to(121)).toHaveLength(0);
  });
  it('45 одновременных нагадувань (больше батча 40) доставляются все по одному разу', async () => {
    const at = Date.now() + 4000;
    await Promise.all(Array.from({ length: 45 }, (_, i) => create(1000 + i, { firstAtMs: null, mainAtMs: at })));
    const got = () => w.tg.calls.filter((c) => c.p.text?.includes('Час виходити'));
    await until(() => got().length >= 45, 12000);
    await sleep(500);
    expect(got()).toHaveLength(45);
    expect(new Set(got().map((c) => c.p.chat_id)).size).toBe(45);
  }, 25000);
  it('429 от Telegram: повтор и одна успешная доставка', async () => {
    await create(122, { firstAtMs: null, mainAtMs: Date.now() + 1000 });
    w.tg.queue.push({ ok: false, error_code: 429, parameters: { retry_after: 1 } });
    await until(() => w.tg.to(122).length >= 3, 30000);
    await sleep(500);
    const c = w.tg.to(122);
    expect(c).toHaveLength(3); // confirmation, 429, retry
    expect(c[2].at - c[1].at).toBeGreaterThan(19000);
  }, 40000);
  it('пользователь заблокировал бота после создания: без бесконечных повторов', async () => {
    await create(123, { firstAtMs: null, mainAtMs: Date.now() + 1000 });
    w.tg.blocked.add('123');
    await sleep(2200);
    w.tg.blocked.clear();
    expect(await list(123)).toContain('немає');
  });
});
