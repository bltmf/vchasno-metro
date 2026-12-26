import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_ID, WEBHOOK_SECRET, signInitData, startWorker, tripBody } from '../helpers/harness.mjs';

let w;
beforeAll(async () => { w = await startWorker(); });
afterAll(() => w.mf.dispose());
beforeEach(() => w.tg.reset());
const now = () => Math.floor(Date.now() / 1000);
const status = async (initData, action) => (await w.api({ ...tripBody(1), initData }, action)).status;

describe('Mini App: initData', () => {
  it('принимает корректную подпись', async () => expect(await status(signInitData({ id: 1 }))).toBe(200));
  it('принимает подпись с полями signature, start_param, chat_instance', async () => {
    const extra = { signature: 'abc_-', start_param: 'x', chat_instance: '-1', chat_type: 'private' };
    expect(await status(signInitData({ id: 1 }, { extra }))).toBe(200);
  });
  it('принимает кириллицу, эмодзи и & в имени', async () =>
    expect(await status(signInitData({ id: 1, first_name: 'Тимофій & 🚇 =+%' }))).toBe(200));
  it.each([['пустая строка', ''], ['нет поля', undefined], ['null', null], ['число', 42], ['объект', { a: 1 }], ['массив', []], ['мусор', '%%%&&=='], ['только hash', 'hash=00']])(
    'отклоняет: %s', async (_n, v) => expect(await status(v)).toBe(401));
  it('отклоняет подмену user.id', async () => {
    const p = new URLSearchParams(signInitData({ id: 1 }));
    p.set('user', JSON.stringify({ id: 2 }));
    expect(await status(p.toString())).toBe(401);
  });
  it('отклоняет подпись другим токеном', async () =>
    expect(await status(signInitData({ id: 1 }, { token: '1:other' }))).toBe(401));
  it('отклоняет добавленное неподписанное поле', async () =>
    expect(await status(signInitData({ id: 1 }) + '&evil=1')).toBe(401));
  it('отклоняет дубль поля user', async () =>
    expect(await status('user=%7B%22id%22%3A2%7D&' + signInitData({ id: 1 }))).toBe(401));
  it('отклоняет hash в верхнем регистре и обрезанный hash', async () => {
    const p = new URLSearchParams(signInitData({ id: 1 }));
    const h = p.get('hash');
    p.set('hash', h.slice(0, 32));
    expect(await status(p.toString())).toBe(401);
  });
  it('граница срока: 23:59 принимается, 24:01 отклоняется', async () => {
    expect(await status(signInitData({ id: 1 }, { authDate: now() - 86340 }))).toBe(200);
    expect(await status(signInitData({ id: 1 }, { authDate: now() - 86460 }))).toBe(401);
  });
  it('auth_date из будущего: +4 мин принимается, +6 мин отклоняется', async () => {
    expect(await status(signInitData({ id: 1 }, { authDate: now() + 240 }))).toBe(200);
    expect(await status(signInitData({ id: 1 }, { authDate: now() + 360 }))).toBe(401);
  });
  it.each(['0', '-5', 'NaN', '', 'Infinity'])('отклоняет auth_date=%s', async (authDate) =>
    expect(await status(signInitData({ id: 1 }, { authDate }))).toBe(401));
  it('отклоняет подписанные данные без id пользователя', async () => {
    expect(await status(signInitData({ first_name: 'x' }))).toBe(401);
    expect(await status(signInitData(null))).toBe(401);
  });
  it('отмена тоже требует подпись', async () => expect(await status('', '/cancel')).toBe(401));
  it('после отказа ничего не сохраняется и не отправляется', async () => {
    await status('');
    expect(w.tg.calls).toHaveLength(0);
  });
});

describe('Изоляция пользователей', () => {
  it('чужое нагадування нельзя отменить через API', async () => {
    const { id } = await (await w.api(tripBody(10))).json();
    await w.api({ initData: signInitData({ id: 11 }), id }, '/cancel');
    w.tg.reset();
    await w.say(10, '/reminders');
    expect(w.tg.texts(10)[0]).toContain('(1/5)');
  });
  it('чужое нагадування нельзя отменить кнопкой', async () => {
    const { id } = await (await w.api(tripBody(12))).json();
    await w.press(13, `rem_cancel:${id}`);
    await w.press(13, `rem_list_cancel:${id}`);
    w.tg.reset();
    await w.say(12, '/reminders');
    expect(w.tg.texts(12)[0]).toContain('(1/5)');
  });
  it('chatId из тела запроса игнорируется', async () => {
    await w.api(tripBody(14, { chatId: 15, user: { id: 15 } }));
    expect(w.tg.to(15)).toHaveLength(0);
    expect(w.tg.to(14)).toHaveLength(1);
  });
  it('SQL-инъекция в id не удаляет записи', async () => {
    await w.api(tripBody(16));
    await w.api({ initData: signInitData({ id: 17 }), id: "' OR 1=1 --" }, '/cancel');
    w.tg.reset();
    await w.say(16, '/reminders');
    expect(w.tg.texts(16)[0]).toContain('(1/5)');
  });
});

describe('Webhook и админ-права', () => {
  const upd = { message: { message_id: 1, chat: { id: 20 }, from: { id: 20 }, text: '/start' } };
  it('без секрета и с неверным секретом: 403', async () => {
    expect((await w.post('/webhook', upd)).status).toBe(403);
    expect((await w.post('/webhook', upd, { 'X-Telegram-Bot-Api-Secret-Token': 'x' })).status).toBe(403);
    expect(w.tg.calls).toHaveLength(0);
  });
  it('с верным секретом: 200', async () =>
    expect((await w.post('/webhook', upd, { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET })).status).toBe(200));
  it.each(['/stats', '/banned', '/ban 5', '/unban 5', '/reply 5 hi', '/broadcast hi', '/test hi', '📊 Статистика', '🚫 Заблоковані'])(
    'обычный пользователь не может выполнить %s', async (cmd) => {
      await w.say(21, cmd);
      expect(w.tg.calls.every((c) => String(c.p.chat_id) === '21')).toBe(true);
      expect(w.tg.texts(21)[0]).toContain('Щоб спланувати поїздку');
      expect(await w.kv.get('bugban:5')).toBeNull();
    });
  it('обычный пользователь не может забанить кнопкой', async () => {
    await w.press(21, 'bug_ban:5');
    expect(await w.kv.get('bugban:5')).toBeNull();
  });
  it('обычный пользователь не видит админ-кнопок', async () => {
    await w.say(21, '/start');
    expect(JSON.stringify(w.tg.to(21)[0].p.reply_markup)).not.toContain('Статистика');
  });
  it('HTML в имени и тексте репорта экранируется', async () => {
    await w.message(22, { from: w.user(22, { first_name: '<b>x</b>', username: 'a' }), text: '/bug <a href="tg://user?id=1">x</a> & <script>' });
    const t = w.tg.texts(ADMIN_ID)[0];
    expect(t).toContain('&lt;script&gt;');
    expect(t).toContain('&lt;b&gt;x');
  });
  it('HTML в названии станции экранируется', async () => {
    const r = await w.api(tripBody(23, { fromName: '<b>', toName: '</b><a href="http://evil">', boardTime: '<i>' }));
    expect(r.status).toBe(200);
    expect(w.tg.texts(23)[0]).not.toContain('<a href');
  });
  it('[BUG-06] без WEBHOOK_SECRET воркер не должен принимать апдейты от кого угодно', async () => {
    const open = await startWorker({ bindings: { WEBHOOK_SECRET: '' } });
    try {
      const forged = { message: { message_id: 1, chat: { id: ADMIN_ID }, from: { id: ADMIN_ID }, text: '/ban 777' } };
      const res = await open.post('/webhook', forged);
      expect({ status: res.status, banned: (await open.kv.get('bugban:777')) !== null }).toEqual({ status: 403, banned: false });
    } finally { await open.mf.dispose(); }
  });
});
