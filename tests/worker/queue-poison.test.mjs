import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signInitData, startWorker, tripBody, until } from '../helpers/harness.mjs';

// Each test gets its own worker: the corrupted record stays in the queue forever.
let w;
beforeEach(async () => { w = await startWorker(); });
afterEach(() => w.mf.dispose());

describe('[BUG-01] Одна некорректная запись не должна ломать общую очередь', () => {
  it('контроль: без некорректной записи пользователь Б получает нагадування', async () => {
    await w.api(tripBody(2, { firstAtMs: null, mainAtMs: Date.now() + 2000 }));
    expect(await until(() => w.tg.texts(2).some((t) => t.includes('Час виходити')), 8000)).toBe(true);
  });
  it('пользователь А шлёт огромный leadMin, пользователь Б всё равно получает нагадування', async () => {
    const n = Date.now();
    await w.api(tripBody(1, { leadMin: 1e300, lobbyCloses: true, firstAtMs: null, mainAtMs: n + 1000 }));
    const b = await w.api(tripBody(2, { firstAtMs: null, mainAtMs: n + 2500 }));
    expect(b.status).toBe(200);
    expect(await until(() => w.tg.texts(2).some((t) => t.includes('Час виходити')), 12000)).toBe(true);
  }, 30000);
  it('после mainAtMs=1e300 пользователь Б может отменить своё нагадування', async () => {
    await w.api(tripBody(1, { mainAtMs: 1e300 }));
    const { id } = await (await w.api(tripBody(2))).json();
    const r = await w.api({ initData: signInitData({ id: 2 }), id }, '/cancel');
    expect(r.status).toBe(200);
  });
});
