import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_ID, startWorker, tripBody } from '../helpers/harness.mjs';

let w;
beforeAll(async () => { w = await startWorker(); });
afterAll(() => w.mf.dispose());
beforeEach(() => w.tg.reset());
const last = (id) => w.tg.texts(id).at(-1);
const photo = [{ file_id: 'x' }];

describe('Команды', () => {
  it('[BUG-02] кнопка запуска под полем ввода не открывает приложение без initData', async () => {
    // Telegram docs: initData is empty when a Mini App is launched from a reply-keyboard button
    await w.say(199, '/start');
    const kb = w.tg.to(199)[0].p.reply_markup.keyboard ?? [];
    expect(kb.flat().filter((b) => b.web_app)).toEqual([]);
  });
  it('/start и /start с параметром', async () => {
    await w.say(200, '/start'); await w.say(200, '/start ref1');
    expect(w.tg.texts(200).every((t) => t.includes('Вчасно · Метро Харків'))).toBe(true);
  });
  it('/reminders без записей', async () => { await w.say(201, '/reminders'); expect(last(201)).toContain('немає'); });
  it('кнопка «Нагадування» работает как /reminders', async () => { await w.say(201, '🔔 Нагадування'); expect(last(201)).toContain('немає'); });
  it('/reminders: 5 записей, отмена из списка обновляет сообщение', async () => {
    for (let i = 0; i < 5; i++) await w.api(tripBody(202, { toName: 'Ім. О.С. Масельського ' + i }));
    await w.say(202, '/reminders');
    const kb = w.tg.to(202).at(-1).p.reply_markup.inline_keyboard;
    expect(kb).toHaveLength(5);
    await w.press(202, kb[0][0].callback_data);
    expect(w.tg.to(202, 'editMessageText')[0].p.text).toContain('(4/5)');
  });
  it('/cancel без активного действия', async () => { await w.say(203, '/cancel'); expect(last(203)).toContain('Немає активної дії'); });
  it('произвольный текст, стикер и неизвестный callback не роняют бота', async () => {
    await w.say(204, 'привіт'); await w.message(204, { sticker: {} }); await w.press(204, 'zzz');
    expect(w.tg.to(204)).toHaveLength(2);
    expect(w.tg.calls.filter((c) => c.method === 'answerCallbackQuery')).toHaveLength(1);
  });
  it.each([{}, { edited_message: {} }, { message: {} }, { message: { chat: { id: 1 } } }, { callback_query: { id: 'a' } }, { my_chat_member: {} }])(
    'нестандартный апдейт %j: 200', async (u) => expect((await w.webhook(u)).status).toBe(200));
});

describe('/bug', () => {
  it('диалог: запрос, отправка, кулдаун', async () => {
    await w.say(210, '/bug'); await w.say(210, 'не працює');
    expect(last(ADMIN_ID)).toContain('не працює');
    expect(last(210)).toContain('Дякуємо');
    await w.say(210, '/bug');
    expect(last(210)).toContain('Зачекайте');
  });
  it('/bug текст одной командой', async () => { await w.say(211, '/bug одразу'); expect(last(ADMIN_ID)).toContain('одразу'); });
  it('отмена кнопкой', async () => {
    await w.say(212, '/bug'); await w.say(212, '❌ Скасувати'); await w.say(212, 'текст');
    expect(w.tg.to(ADMIN_ID)).toHaveLength(0);
  });
  it('текст 4096 символов «&» разбивается и доходит полностью', async () => {
    await w.say(213, '/bug'); await w.say(213, '&'.repeat(4096));
    const n = w.tg.texts(ADMIN_ID).join('').match(/&amp;/g).length;
    expect(n).toBe(4096);
    expect(last(213)).toContain('Дякуємо');
  });
  it('альбом из 5 фото, пришедший параллельно, доходит целиком одним репортом', async () => {
    await w.say(214, '/bug');
    await Promise.all(Array.from({ length: 5 }, (_, i) => w.message(214, { photo, media_group_id: 'g1', caption: i ? undefined : 'опис' })));
    expect(w.tg.to(ADMIN_ID, 'copyMessage')).toHaveLength(5);
    expect(w.tg.texts(214).filter((t) => t.includes('Дякуємо'))).toHaveLength(1);
  });
  it.each([['audio', { audio: {} }], ['video_note', { video_note: {} }], ['sticker', { sticker: {} }]])(
    '[BUG-08] %s: вложение доходит до автора или пользователь узнаёт, что тип не поддерживается', async (n, m) => {
      const id = 220 + n.length;
      await w.say(id, '/bug'); await w.message(id, m);
      const copied = w.tg.to(ADMIN_ID, 'copyMessage').length === 1;
      expect(copied || !last(id).includes('Дякуємо')).toBe(true);
    });
  it('[BUG-08] фото с подписью «/bug опис» принимается как репорт', async () => {
    await w.message(232, { photo, caption: '/bug не видно схему' });
    expect(w.tg.to(ADMIN_ID).length).toBeGreaterThan(0);
  });
  it('автор недоступен: пользователь видит ошибку, кулдаун не ставится', async () => {
    w.tg.blocked.add(String(ADMIN_ID));
    await w.say(231, '/bug x');
    expect(last(231)).toContain('Не вдалося');
    expect(await w.kv.get('bugcool:231')).toBeNull();
  });
});

describe('Админ', () => {
  it('Reply на репорт уходит автору репорта', async () => {
    await w.say(240, '/bug питання');
    const id = w.tg.nextId - 2;
    await w.message(ADMIN_ID, { text: 'відповідь <3', reply_to_message: { message_id: id } });
    expect(last(240)).toContain('відповідь &lt;3');
  });
  it('/ban блокирует /bug, /unban возвращает', async () => {
    await w.say(ADMIN_ID, '/ban 241'); await w.say(241, '/bug x');
    expect(last(241)).toContain('обмежена');
    await w.say(ADMIN_ID, '/unban 241'); await w.say(241, '/bug x');
    expect(last(241)).toContain('Дякуємо');
  });
  it('/ban без id и с текстом показывает формат', async () => {
    await w.say(ADMIN_ID, '/ban'); await w.say(ADMIN_ID, '/ban abc');
    expect(w.tg.texts(ADMIN_ID).every((t) => t.includes('Формат'))).toBe(true);
  });
  it('кнопка «Заблоковані» показывает список', async () => {
    await w.say(ADMIN_ID, '/ban 242'); await w.say(ADMIN_ID, '🚫 Заблоковані');
    expect(last(ADMIN_ID)).toContain('242');
  });
  it('[BUG-07] команда /banned показывает список', async () => {
    await w.say(ADMIN_ID, '/ban 243'); await w.say(ADMIN_ID, '/banned');
    expect(last(ADMIN_ID)).toContain('Заблоковані на /bug');
  });
  it('/stats', async () => { await w.say(ADMIN_ID, '/stats'); expect(last(ADMIN_ID)).toContain('Статистика'); });
  it('/reply', async () => { await w.say(ADMIN_ID, '/reply 244 привіт'); expect(last(244)).toContain('привіт'); });
  it('/broadcast порциями по 40 без пропусков и повторов', async () => {
    const x = await startWorker();
    try {
      for (let i = 0; i < 55; i++) await x.kv.put(`user:${5000 + i}`, '{}');
      await x.kv.put(`user:${ADMIN_ID}`, JSON.stringify({ seenAt: Date.now() }));
      await x.say(ADMIN_ID, '/broadcast новина');
      await x.say(ADMIN_ID, '/broadcast --offset=40 новина');
      const got = x.tg.calls.filter((c) => c.p.text === 'новина').map((c) => c.p.chat_id);
      expect(got).toHaveLength(56);
      expect(new Set(got).size).toBe(56);
    } finally { await x.mf.dispose(); }
  });
});

describe('Сбои и окружение', () => {
  it.each(['/start', '/reminders', '/cancel', '/bug'])('[BUG-04] KV недоступен для записи: %s всё равно отвечает', async (cmd) => {
    await w.say(250, cmd, { 'x-test-kv-readonly': '1' });
    expect(w.tg.to(250).length).toBeGreaterThan(0);
  });
  it('KV недоступен для записи: нагадування создаётся', async () => {
    const r = await w.post('/api/reminders', tripBody(251), { 'x-test-kv-readonly': '1' });
    expect(r.status).toBe(200);
  });
  const chat = { id: -500, type: 'group' };
  it('[BUG-09] группа: /start@vchasno_khmetro_bot получает ответ', async () => {
    await w.message(260, { chat, text: '/start@vchasno_khmetro_bot' });
    const m = w.tg.to(-500)[0].p;
    expect(w.tg.handle('sendMessage', m).ok).toBe(true);
  });
  it('[BUG-09] группа: /reminders не показывает личные поездки', async () => {
    await w.api(tripBody(261, { fromName: 'Секретна' }));
    await w.message(261, { chat, text: '/reminders' });
    expect(w.tg.texts(-500).join()).not.toContain('Секретна');
  });
});
