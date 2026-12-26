import { expect, test } from '@playwright/test';
import { signInitData, startWorker } from '../helpers/harness.mjs';

let w;
test.beforeAll(async () => { w = await startWorker({ port: 8799 }); });
test.afterAll(() => w.mf.dispose());
test.beforeEach(() => w.tg.reset());

let uid = 9000;
/** Opens the real build with a stubbed Telegram client; the reminder API is the real worker. */
async function open(page, { initData, cloud, before, tg = true } = {}) {
  const id = ++uid;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
  await page.route(/telegram\.org|fonts\.g|metro\.kharkiv\.ua/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  const data = initData ?? signInitData({ id, first_name: 'E2E' });
  if (tg) await page.addInitScript(([d, c]) => {
    window.__links = [];
    window.Telegram = { WebApp: {
      initData: d, colorScheme: 'light', ready() {}, expand() {}, onEvent() {}, offEvent() {},
      requestWriteAccess: (cb) => cb(false),
      openTelegramLink: (u) => window.__links.push(u),
      ...(c ? { CloudStorage: { getItem: (k, cb) => setTimeout(() => cb(null, c[k] ?? ''), 50), setItem: (k, v) => { c[k] = v; } } } : {}),
    } };
  }, [data, cloud]);
  if (before) await before(page);
  await page.goto('./');
  return { id, errors };
}
const field = (page, n) => page.locator('.station-combo-card').nth(n);
async function pick(page, n, name) {
  await field(page, n).locator('.station-combo-header').click();
  await field(page, n).locator('.station-option', { hasText: name }).first().click();
}
async function plan(page, from = 'Наукова', to = 'Левада') {
  await page.locator('.date-trigger').click();
  await page.getByRole('button', { name: 'Завтра', exact: true }).click();
  await pick(page, 0, from);
  await pick(page, 1, to);
  await expect(page.locator('.hero-summary')).toBeVisible();
}
const remind = (page) => page.locator('.result-footer .chip-btn').first();
const submit = (page) => page.locator('.rem-submit-btn');

test.describe('Планировщик', () => {
  test('маршрут строится, время согласовано, ошибок в консоли нет', async ({ page }) => {
    const { errors } = await open(page);
    await plan(page);
    const [a, b] = await page.locator('.hero-enter-time').allTextContents();
    expect(a < b).toBe(true);
    expect(await page.locator('.leg-block').count()).toBeGreaterThanOrEqual(2);
    expect(errors).toEqual([]);
  });
  test('поиск с клавиатуры: алиас и Enter, «не знайдено»', async ({ page }) => {
    await open(page);
    const h = field(page, 0).locator('.station-combo-header');
    await h.click(); await h.click();
    await page.locator('.station-combo-input').fill('щщщ');
    await expect(page.getByText('Станцію не знайдено')).toBeVisible();
    await page.locator('.station-combo-input').fill('барабан');
    await page.keyboard.press('Enter');
    await expect(field(page, 0)).toContainText('Академіка Барабашова');
  });
  test('одинаковые станции и пересадочный узел дают подсказку вместо маршрута', async ({ page }) => {
    await open(page);
    await pick(page, 0, 'Університет'); await pick(page, 1, 'Університет');
    await expect(page.getByText('Оберіть різні')).toBeVisible();
    await pick(page, 1, 'Держпром');
    await expect(page.getByText('пішки переходом ~3 хв')).toBeVisible();
  });
  test('обмен станций, «Скинути», варианты рейсов', async ({ page }) => {
    await open(page); await plan(page);
    await page.getByLabel('Поміняти станції місцями').click();
    await expect(field(page, 0)).toContainText('Левада');
    const before = await page.locator('.hero-enter-time').first().textContent();
    await page.locator('.alt-tab').last().click();
    await expect(page.locator('.hero-enter-time').first()).not.toHaveText(before);
    await page.getByLabel('Скинути введені дані').click();
    await expect(field(page, 0)).toContainText('Звідки їдемо?');
  });
  test('план сохраняется после перезагрузки', async ({ page }) => {
    await open(page); await plan(page); await page.reload();
    await expect(field(page, 0)).toContainText('Наукова');
    await expect(page.locator('.hero-summary')).toBeVisible();
  });
  test('план подтягивается из Telegram CloudStorage на новом устройстве', async ({ page }) => {
    await open(page, { cloud: { vchasno_plan_state: JSON.stringify({ fromId: 'levada', toId: 'naukova' }) } });
    await expect(field(page, 0)).toContainText('Левада');
  });
  test('«Поділитися» открывает ссылку Telegram с текстом поездки', async ({ page }) => {
    await open(page); await plan(page);
    await page.getByRole('button', { name: 'Поділитися' }).click();
    const [u] = await page.evaluate(() => window.__links);
    expect(new URL(u).host).toBe('t.me');
    expect(new URL(u).searchParams.get('text')).toContain('Наукова → Левада');
  });
  test('пояс устройства Лос-Анджелес: дата и время киевские', async ({ browser }) => {
    const ctx = await browser.newContext({ timezoneId: 'America/Los_Angeles', locale: 'uk-UA' });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2027-01-11T06:00:00Z')); // Mon 08:00 Kyiv, Sun 22:00 in LA
    await open(page);
    await expect(page.locator('.date-trigger')).toContainText('11');
    await expect(page.locator('.day-badge')).toHaveText('Будній');
    await expect(page.locator('.dual-time-half.active')).toContainText('08:45');
    await ctx.close();
  });
  test('открытие в 21:59: предлагается завтра 09:00', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-01-11T19:59:00Z'));
    await open(page);
    await expect(page.locator('.date-trigger')).toContainText('Завтра');
    await expect(page.locator('.dual-time-half.active')).toContainText('09:00');
  });
});

test.describe('Нагадування: приложение → воркер → Telegram', () => {
  test('поставить, изменить, отменить', async ({ page }) => {
    const { id } = await open(page); await plan(page);
    await remind(page).click();
    await page.locator('.rem-preset-chip', { hasText: '20 хв' }).click();
    await submit(page).click();
    await expect(page.locator('.rem-status-ok')).toBeVisible();
    expect(w.tg.texts(id)[0]).toContain('за 20 хв');
    await expect(page.locator('.rem-sheet')).toBeHidden();
    await expect(remind(page)).toContainText('20');
    await remind(page).click();
    await page.locator('.rem-preset-chip', { hasText: '30 хв' }).click();
    await submit(page).click();
    await expect(page.locator('.rem-sheet')).toBeHidden();
    await w.say(id, '/reminders');
    expect(w.tg.texts(id).at(-1)).toContain('(1/5)');
    await remind(page).click();
    await page.locator('.rem-cancel-btn').click();
    await expect(page.locator('.rem-sheet')).toBeHidden();
    await w.say(id, '/reminders');
    expect(w.tg.texts(id).at(-1)).toContain('немає');
  });
  test('бот не запущен: понятная инструкция', async ({ page }) => {
    const { id } = await open(page); await plan(page);
    w.tg.blocked.add(String(id));
    await remind(page).click(); await submit(page).click();
    await expect(page.locator('.rem-status-err')).toContainText('натисніть «Старт»');
  });
  test('нет сети: ошибка, повтор срабатывает', async ({ page }) => {
    await open(page); await plan(page);
    await page.route('**/api/reminders', (r) => r.abort());
    await remind(page).click(); await submit(page).click();
    await expect(page.locator('.rem-status-err')).toContainText('Не вдалося');
    await page.unroute('**/api/reminders');
    await submit(page).click();
    await expect(page.locator('.rem-status-ok')).toBeVisible();
  });
  test('быстрый двойной клик не создаёт два нагадування', async ({ page }) => {
    const { id } = await open(page); await plan(page);
    await remind(page).click(); await submit(page).dblclick();
    await expect(page.locator('.rem-sheet')).toBeHidden();
    await w.say(id, '/reminders');
    expect(w.tg.texts(id).at(-1)).toContain('(1/5)');
  });
  test('[BUG-02] запуск кнопкой под полем ввода (initData пуст): нагадування не должно падать с «нет связи»', async ({ page }) => {
    await open(page, { initData: '' }); await plan(page);
    await remind(page).click(); await submit(page).click();
    await expect(page.locator('.rem-status')).toBeVisible();
    await expect(page.locator('.rem-status')).not.toContainText('Не вдалося зв’язатися із сервером');
  });
  test('[BUG-10] сессия старше 24 часов: просьба переоткрыть приложение, а не «нет связи»', async ({ page }) => {
    await open(page, { initData: signInitData({ id: 1 }, { authDate: Math.floor(Date.now() / 1000) - 90000 }) }); await plan(page);
    await remind(page).click(); await submit(page).click();
    await expect(page.locator('.rem-status')).toBeVisible();
    await expect(page.locator('.rem-status')).not.toContainText('Не вдалося зв’язатися із сервером');
  });
  test('[BUG-12] отмена в чате отражается в приложении после перезапуска', async ({ page }) => {
    const { id } = await open(page); await plan(page);
    await remind(page).click(); await submit(page).click();
    await expect(page.locator('.rem-sheet')).toBeHidden();
    await w.press(id, w.tg.to(id)[0].p.reply_markup.inline_keyboard[0][0].callback_data);
    await page.reload();
    await expect(page.locator('.hero-summary')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(remind(page)).not.toHaveClass(/active/);
  });
});

test.describe('Устойчивость', () => {
  test('расписание не загрузилось: сообщение и кнопка повтора', async ({ page }) => {
    let fail = true;
    await open(page, { before: (p) => p.route('**/schedule.json', (r) => (fail ? r.fulfill({ status: 500 }) : r.continue())) });
    const retry = page.locator('.app-content button').first();
    await expect(retry).toBeVisible();
    fail = false; await retry.click();
    await expect(field(page, 0)).toBeVisible();
  });
  for (const [name, v] of [['битый JSON', '{'], ['null', 'null'], ['чужие станции и HTML', JSON.stringify({ fromId: '<img src=x onerror=alert(1)>', toId: 'zzz', dateISO: '9999-99-99', targetTime: '99:99' })]])
    test(`испорченный localStorage (${name}) не ломает запуск`, async ({ page }) => {
      const { errors } = await open(page, { before: (p) => p.addInitScript((x) => { localStorage.setItem('vchasno_plan_state', x); localStorage.setItem('vchasno_reminders', x); }, v) });
      await expect(field(page, 0)).toBeVisible();
      expect(errors).toEqual([]);
    });
  test('[BUG-03] localStorage заблокирован браузером: приложение открывается', async ({ page }) => {
    await open(page, { before: (p) => p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } })) });
    await expect(field(page, 0)).toBeVisible();
  });
  test('обычный браузер без Telegram: планировщик работает', async ({ page }) => {
    const { errors } = await open(page, { tg: false }); await plan(page);
    expect(errors).toEqual([]);
  });
});

test.describe('Интерфейс', () => {
  test('схема: маршрут двумя касаниями, карточка станции, Escape', async ({ page }) => {
    const { errors } = await open(page);
    await page.getByRole('button', { name: 'Схема' }).click();
    const spots = page.locator('.vmap-hotspot');
    await expect(spots).toHaveCount(27);
    await page.waitForTimeout(400);
    await spots.nth(0).click(); await page.waitForTimeout(350); await spots.nth(20).click();
    await expect(page.locator('.vmap-route-bar-sub')).toContainText('хв');
    await page.getByLabel('Скинути маршрут').click();
    await spots.nth(1).dblclick();
    await expect(page.locator('.st-modal-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.st-modal-sheet')).toBeHidden();
    expect(errors).toEqual([]);
  });
  test('тема переключается и сохраняется', async ({ page }) => {
    await open(page);
    await page.getByLabel('Перемкнути тему').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
  for (const width of [320, 390, 768])
    test(`ширина ${width}: нет горизонтальной прокрутки на всех вкладках`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await open(page); await plan(page, 'Холодна гора', 'Захисників України');
      for (const tab of ['Спланувати', 'Схема', 'Про проєкт']) {
        await page.getByRole('button', { name: tab }).click();
        await page.waitForTimeout(400);
        const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(o, tab).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `node_modules/.shots/${width}-${tab.slice(0, 5)}.png` });
      }
    });
});
