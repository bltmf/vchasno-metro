import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DayType, ScheduleData, TripOption } from '../../src/types';
import { calculateTrips, findHubWalk, formatMin, getEdgeWalks, parseTimeStr } from '../../src/lib/router';

const data = JSON.parse(readFileSync('public/data/schedule.json', 'utf8')) as ScheduleData;
const st = data.lines.flatMap((l) => l.stations);
const days: DayType[] = ['weekday', 'weekend'];

describe('formatMin / parseTimeStr', () => {
  it.each([[0, '00:00'], [1439, '23:59'], [1440, '00:00'], [1475, '00:35'], [-1, '23:59']])('formatMin(%i)=%s', (a, b) => expect(formatMin(a)).toBe(b));
  it.each([['04:00', 240], ['03:59', 1679], ['00:00', 1440], ['23:59', 1439], ['', 1440], ['abc', 1440]])('parse(%s)=%i', (a, b) => expect(parseTimeStr(a)).toBe(b));
});

describe('Расписание', () => {
  it('30 станций, у каждой оба дня и нужные направления', () => {
    expect(st).toHaveLength(30);
    for (const d of days) for (const l of data.lines) for (const s of l.stations) {
      const ends = [l.stations[0].id, l.stations.at(-1)!.id].filter((e) => e !== s.id);
      for (const e of ends) expect(data.schedules[d][s.id][e].length, `${d} ${s.id}->${e}`).toBeGreaterThan(30);
    }
  });
  it('время строго возрастает, t совпадает с time', () => {
    for (const d of days) for (const [s, dirs] of Object.entries(data.schedules[d])) for (const list of Object.values(dirs))
      list.forEach((e, i) => {
        expect(formatMin(e.t), s).toBe(e.time);
        if (i) expect(e.t, `${d} ${s} ${e.time}`).toBeGreaterThan(list[i - 1].t);
      });
  });
});

/** Every departure exists in the timetable, walking time is respected, times are consistent. */
function checkTrip(t: TripOption, day: DayType, tag: string) {
  t.legs.forEach((leg, i) => {
    const deps = data.schedules[day][leg.fromStation.id][leg.directionTerminal.id];
    if (!deps.some((d) => d.t === leg.departMin)) throw new Error(tag + ' нет такого рейса');
    if (leg.arriveMin <= leg.departMin) throw new Error(tag + ' прибытие раньше отправления');
    if (i > 0) {
      const walk = findHubWalk(data, t.legs[i - 1].toStation.id, leg.fromStation.id);
      if (!walk) throw new Error(tag + ' пересадка не в узле');
      if (leg.departMin < t.legs[i - 1].arriveMin + walk.minutes) throw new Error(tag + ' не успеть на пересадку');
    }
  });
  if (t.totalMinutes !== t.exitSurfaceMin - t.enterLobbyMin || t.totalMinutes <= 0) throw new Error(tag + ' длительность ' + t.totalMinutes);
  if (t.enterLobbyMin > 1320) throw new Error(tag + ' вход после 22:00');
}

describe('Все маршруты: 870 пар × 2 дня × 2 режима × 7 моментов', () => {
  const times = ['04:00', '05:30', '08:00', '13:37', '21:59', '22:30', '00:10'];
  for (const day of days) it(day, () => {
    let n = 0;
    for (const a of st) for (const b of st) {
      if (a.id === b.id) continue;
      for (const time of times) for (const mode of ['arriveBy', 'departAt'] as const) {
        const r = calculateTrips(data, day, a.id, b.id, mode, time, 0);
        const tag = `${a.name}→${b.name} ${day} ${mode} ${time}`;
        if (findHubWalk(data, a.id, b.id)) { expect(r).toBeNull(); continue; }
        if (!r) throw new Error(tag + ' маршрут не найден');
        const rec = r.alternatives[r.recommendedIndex];
        const target = parseTimeStr(time);
        if (!rec || r.alternatives.length > 3) throw new Error(tag + ' варианты');
        r.alternatives.forEach((t) => checkTrip(t, day, tag));
        if (mode === 'arriveBy') {
          const next = r.alternatives[r.recommendedIndex + 1];
          if (rec.exitSurfaceMin > target && r.recommendedIndex !== 0) throw new Error(tag + ' опоздание');
          if (next && next.exitSurfaceMin <= target) throw new Error(tag + ' есть вариант позже и вовремя');
        } else {
          const prev = r.alternatives[r.recommendedIndex - 1];
          if (prev && prev.enterLobbyMin >= target) throw new Error(tag + ' есть вариант раньше');
          if (rec.enterLobbyMin < target && !r.afterCloseNotice && target <= 1320 && r.recommendedIndex !== r.alternatives.length - 1) throw new Error(tag + ' поезд уже ушёл');
        }
        n++;
      }
    }
    expect(n).toBeGreaterThan(12000);
  }, 120000);
});

describe('Граничные случаи', () => {
  const calc = (a: string, b: string, m: 'arriveBy' | 'departAt' = 'departAt', t = '09:00') => calculateTrips(data, 'weekday', a, b, m, t, 0);
  it('та же станция и неизвестная станция: null', () => { expect(calc('levada', 'levada')).toBeNull(); expect(calc('levada', 'nope')).toBeNull(); });
  it('соседи по узлу: поезд не нужен', () => expect(calc('universytet', 'derzhprom')).toBeNull());
  it('отъезд после закрытия помечается', () => expect(calc('levada', 'vokzalna', 'departAt', '23:00')!.afterCloseNotice).toBe(true));
  it('прибытие раньше первого поезда: показан первый, помечен опозданием', () =>
    expect(calc('levada', 'vokzalna', 'arriveBy', '04:30')!.alternatives[0].deltaFromTargetMin).toBeGreaterThan(0));
  it('поездка, начинающаяся с перехода', () => {
    const r = calc('universytet', 'peremoha')!;
    expect(getEdgeWalks(r.alternatives[r.recommendedIndex]).before?.toStation.id).toBe('derzhprom');
  });
  it('нет данных на день: null, без исключения', () =>
    expect(calculateTrips({ ...data, schedules: { weekday: {}, weekend: {} } }, 'weekday', 'levada', 'vokzalna', 'departAt', '09:00', 0)).toBeNull());
});
