import type {
  DayType,
  DepartureEntry,
  MetroLine,
  RouteLeg,
  RouteTransfer,
  ScheduleData,
  Station,
  TimeMode,
  TransferRule,
  TripOption,
} from '../types';

export const LOBBY_CLOSE_MIN = 22 * 60; // 22:00

function clampLobbyEntry(rawEnterMin: number, exitMin: number, hasStarOrLateTrain: boolean) {
  const clampedTo22Close = rawEnterMin > LOBBY_CLOSE_MIN;
  const enterLobbyMin = clampedTo22Close ? LOBBY_CLOSE_MIN : rawEnterMin;
  return {
    enterLobbyMin,
    totalMinutes: exitMin - enterLobbyMin,
    requiresBefore22Entry: hasStarOrLateTrain || clampedTo22Close || rawEnterMin >= LOBBY_CLOSE_MIN,
    clampedTo22Close,
  };
}

export function formatMin(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeStr(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return (h < 4 ? h + 24 : h) * 60 + m;
}

function getLineMap(data: ScheduleData): Map<string, MetroLine> {
  const m = new Map<string, MetroLine>();
  for (const l of data.lines) {
    const schemeColor =
      l.number === 1 ? '#D32C33' : l.number === 2 ? '#0D79AF' : '#00914D';
    m.set(l.id, { ...l, color: schemeColor });
  }
  return m;
}

function computeTravelMinutes(
  data: ScheduleData,
  line: MetroLine,
  fromSt: Station,
  toSt: Station
): number {
  const step = toSt.order > fromSt.order ? 1 : -1;
  let sum = 0;
  for (let i = fromSt.order; i !== toSt.order; i += step) {
    const a = line.stations[i];
    const b = line.stations[i + step];
    sum += data.segmentMinutes[`${a.id}->${b.id}`] ?? 2;
  }
  return sum;
}

function getTerminalForRide(line: MetroLine, fromSt: Station, toSt: Station): Station {
  return toSt.order > fromSt.order
    ? line.stations[line.stations.length - 1]
    : line.stations[0];
}

function resolveLeg(
  data: ScheduleData,
  dayType: DayType,
  line: MetroLine,
  fromSt: Station,
  toSt: Station,
  dep: DepartureEntry
): RouteLeg {
  const terminal = getTerminalForRide(line, fromSt, toSt);
  const estTravel = computeTravelMinutes(data, line, fromSt, toSt);
  const estArrive = dep.t + estTravel;

  const destDeps = data.schedules[dayType]?.[toSt.id]?.[terminal.id] ?? [];
  const exactMatch = destDeps.find(
    (d) => d.t >= estArrive - 2 && d.t <= estArrive + 2 && d.t > dep.t
  );

  return {
    line,
    fromStation: fromSt,
    toStation: toSt,
    directionTerminal: terminal,
    departMin: dep.t,
    arriveMin: exactMatch ? exactMatch.t : estArrive,
    stopsCount: Math.abs(toSt.order - fromSt.order),
    requiresBefore22Entry: Boolean(dep.star || dep.t >= 22 * 60),
  };
}

function findTransferBetweenLines(
  data: ScheduleData,
  stationById: Map<string, Station>,
  lineA: string,
  lineB: string
): { hubA: Station; hubB: Station; minutes: number } | null {
  for (const tr of data.transfers) {
    const s1 = stationById.get(tr.from);
    const s2 = stationById.get(tr.to);
    if (!s1 || !s2) continue;
    if (s1.lineId === lineA && s2.lineId === lineB) {
      return { hubA: s1, hubB: s2, minutes: tr.minutes };
    }
    if (s2.lineId === lineA && s1.lineId === lineB) {
      return { hubA: s2, hubB: s1, minutes: tr.minutes };
    }
  }
  return null;
}

/** Returns the walk between two stations of the same transfer hub, if they form one. */
export function findHubWalk(data: ScheduleData, fromId: string, toId: string): TransferRule | null {
  return (
    data.transfers.find(
      (tr) =>
        (tr.from === fromId && tr.to === toId) || (tr.from === toId && tr.to === fromId)
    ) ?? null
  );
}

/** Walks inside a transfer hub before the first train and after the last one. */
export function getEdgeWalks(trip: TripOption): {
  before: RouteTransfer | null;
  after: RouteTransfer | null;
} {
  const firstLeg = trip.legs[0];
  const lastLeg = trip.legs[trip.legs.length - 1];
  return {
    before: trip.transfers.find((t) => t.toStation.id === firstLeg.fromStation.id) ?? null,
    after: trip.transfers.find((t) => t.fromStation.id === lastLeg.toStation.id) ?? null,
  };
}

function buildOneTransferTrips(
  data: ScheduleData,
  dayType: DayType,
  lineMap: Map<string, MetroLine>,
  stationById: Map<string, Station>,
  fromSt: Station,
  toSt: Station,
  entryBufferMinutes: number
): TripOption[] {
  const fromLine = lineMap.get(fromSt.lineId)!;
  const toLine = lineMap.get(toSt.lineId)!;
  const link = findTransferBetweenLines(data, stationById, fromLine.id, toLine.id);
  if (!link) return [];

  const { hubA: hub1, hubB: hub2, minutes: walkMin } = link;
  const options: TripOption[] = [];

  if (fromSt.id === hub1.id) {
    const term2 = getTerminalForRide(toLine, hub2, toSt);
    const deps2 = data.schedules[dayType]?.[hub2.id]?.[term2.id] ?? [];
    for (const dep2 of deps2) {
      const leg2 = resolveLeg(data, dayType, toLine, hub2, toSt, dep2);
      const rawEnter = leg2.departMin - walkMin - entryBufferMinutes;
      const exitMin = leg2.arriveMin + entryBufferMinutes;
      const entry = clampLobbyEntry(rawEnter, exitMin, leg2.requiresBefore22Entry);
      options.push({
        legs: [leg2],
        transfers: [{ fromStation: hub1, toStation: hub2, walkMinutes: walkMin, waitMinutes: 0 }],
        transfersCount: 1,
        entryBufferMinutes,
        enterLobbyMin: entry.enterLobbyMin,
        boardFirstTrainMin: leg2.departMin,
        arrivePlatformMin: leg2.arriveMin,
        exitSurfaceMin: exitMin,
        totalMinutes: entry.totalMinutes,
        deltaFromTargetMin: 0,
        requiresBefore22Entry: entry.requiresBefore22Entry,
        clampedTo22Close: entry.clampedTo22Close,
      });
    }
    return options;
  }

  if (toSt.id === hub2.id) {
    const term1 = getTerminalForRide(fromLine, fromSt, hub1);
    const deps1 = data.schedules[dayType]?.[fromSt.id]?.[term1.id] ?? [];
    for (const dep1 of deps1) {
      const leg1 = resolveLeg(data, dayType, fromLine, fromSt, hub1, dep1);
      const rawEnter = leg1.departMin - entryBufferMinutes;
      const arriveHub2 = leg1.arriveMin + walkMin;
      const exitMin = arriveHub2 + entryBufferMinutes;
      const entry = clampLobbyEntry(rawEnter, exitMin, leg1.requiresBefore22Entry);
      options.push({
        legs: [leg1],
        transfers: [{ fromStation: hub1, toStation: hub2, walkMinutes: walkMin, waitMinutes: 0 }],
        transfersCount: 1,
        entryBufferMinutes,
        enterLobbyMin: entry.enterLobbyMin,
        boardFirstTrainMin: leg1.departMin,
        arrivePlatformMin: arriveHub2,
        exitSurfaceMin: exitMin,
        totalMinutes: entry.totalMinutes,
        deltaFromTargetMin: 0,
        requiresBefore22Entry: entry.requiresBefore22Entry,
        clampedTo22Close: entry.clampedTo22Close,
      });
    }
    return options;
  }

  const term1 = getTerminalForRide(fromLine, fromSt, hub1);
  const term2 = getTerminalForRide(toLine, hub2, toSt);
  const deps1 = data.schedules[dayType]?.[fromSt.id]?.[term1.id] ?? [];
  const deps2 = data.schedules[dayType]?.[hub2.id]?.[term2.id] ?? [];

  for (const dep1 of deps1) {
    const leg1 = resolveLeg(data, dayType, fromLine, fromSt, hub1, dep1);
    const ready2 = leg1.arriveMin + walkMin;
    const dep2 = deps2.find((d) => d.t >= ready2);
    if (!dep2) continue;

    const leg2 = resolveLeg(data, dayType, toLine, hub2, toSt, dep2);
    const rawEnter = leg1.departMin - entryBufferMinutes;
    const exitMin = leg2.arriveMin + entryBufferMinutes;
    const entry = clampLobbyEntry(
      rawEnter,
      exitMin,
      leg1.requiresBefore22Entry || leg2.requiresBefore22Entry
    );
    options.push({
      legs: [leg1, leg2],
      transfers: [
        {
          fromStation: hub1,
          toStation: hub2,
          walkMinutes: walkMin,
          waitMinutes: leg2.departMin - ready2,
        },
      ],
      transfersCount: 1,
      entryBufferMinutes,
      enterLobbyMin: entry.enterLobbyMin,
      boardFirstTrainMin: leg1.departMin,
      arrivePlatformMin: leg2.arriveMin,
      exitSurfaceMin: exitMin,
      totalMinutes: entry.totalMinutes,
      deltaFromTargetMin: 0,
      requiresBefore22Entry: entry.requiresBefore22Entry,
      clampedTo22Close: entry.clampedTo22Close,
    });
  }

  return options;
}

/**
 * Evaluates 2-transfer routes cutting across the 3rd line in the central triangle
 * (e.g. Холодна гора -> Майдан Конституції -> Історичний музей -> Університет -> Держпром -> Перемога).
 */
function buildTwoTransferTrips(
  data: ScheduleData,
  dayType: DayType,
  lineMap: Map<string, MetroLine>,
  stationById: Map<string, Station>,
  fromSt: Station,
  toSt: Station,
  entryBufferMinutes: number
): TripOption[] {
  const fromLine = lineMap.get(fromSt.lineId)!;
  const toLine = lineMap.get(toSt.lineId)!;
  const midLine = Array.from(lineMap.values()).find(
    (l) => l.id !== fromLine.id && l.id !== toLine.id
  );
  if (!midLine) return [];

  const link1 = findTransferBetweenLines(data, stationById, fromLine.id, midLine.id);
  const link2 = findTransferBetweenLines(data, stationById, midLine.id, toLine.id);
  if (!link1 || !link2) return [];

  // Only meaningful when riding non-zero distance on all 3 lines (or at least midLine)
  if (fromSt.id === link1.hubA.id || toSt.id === link2.hubB.id) return [];
  if (link1.hubB.id === link2.hubA.id) return [];

  const term1 = getTerminalForRide(fromLine, fromSt, link1.hubA);
  const termM = getTerminalForRide(midLine, link1.hubB, link2.hubA);
  const term2 = getTerminalForRide(toLine, link2.hubB, toSt);

  const deps1 = data.schedules[dayType]?.[fromSt.id]?.[term1.id] ?? [];
  const depsM = data.schedules[dayType]?.[link1.hubB.id]?.[termM.id] ?? [];
  const deps2 = data.schedules[dayType]?.[link2.hubB.id]?.[term2.id] ?? [];

  const options: TripOption[] = [];

  for (const dep1 of deps1) {
    const leg1 = resolveLeg(data, dayType, fromLine, fromSt, link1.hubA, dep1);
    const readyM = leg1.arriveMin + link1.minutes;
    const depM = depsM.find((d) => d.t >= readyM);
    if (!depM) continue;

    const legM = resolveLeg(data, dayType, midLine, link1.hubB, link2.hubA, depM);
    const ready2 = legM.arriveMin + link2.minutes;
    const dep2 = deps2.find((d) => d.t >= ready2);
    if (!dep2) continue;

    const leg2 = resolveLeg(data, dayType, toLine, link2.hubB, toSt, dep2);
    const rawEnter = leg1.departMin - entryBufferMinutes;
    const exitMin = leg2.arriveMin + entryBufferMinutes;
    const entry = clampLobbyEntry(
      rawEnter,
      exitMin,
      leg1.requiresBefore22Entry || legM.requiresBefore22Entry || leg2.requiresBefore22Entry
    );

    options.push({
      legs: [leg1, legM, leg2],
      transfers: [
        {
          fromStation: link1.hubA,
          toStation: link1.hubB,
          walkMinutes: link1.minutes,
          waitMinutes: legM.departMin - readyM,
        },
        {
          fromStation: link2.hubA,
          toStation: link2.hubB,
          walkMinutes: link2.minutes,
          waitMinutes: leg2.departMin - ready2,
        },
      ],
      transfersCount: 2,
      entryBufferMinutes,
      enterLobbyMin: entry.enterLobbyMin,
      boardFirstTrainMin: leg1.departMin,
      arrivePlatformMin: leg2.arriveMin,
      exitSurfaceMin: exitMin,
      totalMinutes: entry.totalMinutes,
      deltaFromTargetMin: 0,
      requiresBefore22Entry: entry.requiresBefore22Entry,
      clampedTo22Close: entry.clampedTo22Close,
    });
  }

  return options;
}

/**
 * Pareto-prune dominated options:
 * Option A dominates Option B if A leaves >= B, arrives <= B, and is strictly better
 * (either strictly later departure, strictly earlier arrival, or fewer transfers on exact tie).
 */
function pruneDominatedTrips(candidates: TripOption[]): TripOption[] {
  const kept: TripOption[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const b = candidates[i];
    let dominated = false;
    for (let j = 0; j < candidates.length; j++) {
      if (i === j) continue;
      const a = candidates[j];
      const leavesSameOrLater = a.enterLobbyMin >= b.enterLobbyMin;
      const arrivesSameOrEarlier = a.exitSurfaceMin <= b.exitSurfaceMin;
      if (!leavesSameOrLater || !arrivesSameOrEarlier) continue;

      const strictlyBetterTime =
        a.enterLobbyMin > b.enterLobbyMin || a.exitSurfaceMin < b.exitSurfaceMin;
      const sameTimesFewerTransfers =
        a.enterLobbyMin === b.enterLobbyMin &&
        a.exitSurfaceMin === b.exitSurfaceMin &&
        (a.transfersCount < b.transfersCount || (a.transfersCount === b.transfersCount && j < i));

      if (strictlyBetterTime || sameTimesFewerTransfers) {
        dominated = true;
        break;
      }
    }
    if (!dominated) kept.push(b);
  }

  return kept.sort((a, b) => a.exitSurfaceMin - b.exitSurfaceMin || b.enterLobbyMin - a.enterLobbyMin);
}

function buildAllCandidateTrips(
  data: ScheduleData,
  dayType: DayType,
  fromId: string,
  toId: string,
  entryBufferMinutes: number
): TripOption[] {
  if (fromId === toId || findHubWalk(data, fromId, toId)) return [];
  const lineMap = getLineMap(data);
  const stationById = new Map<string, Station>();
  for (const l of lineMap.values()) {
    for (const s of l.stations) stationById.set(s.id, s);
  }

  const fromSt = stationById.get(fromId);
  const toSt = stationById.get(toId);
  if (!fromSt || !toSt) return [];

  const fromLine = lineMap.get(fromSt.lineId)!;
  const toLine = lineMap.get(toSt.lineId)!;

  if (fromLine.id === toLine.id) {
    const terminal = getTerminalForRide(fromLine, fromSt, toSt);
    const deps = data.schedules[dayType]?.[fromSt.id]?.[terminal.id] ?? [];
    const direct = deps.map((dep) => {
      const leg = resolveLeg(data, dayType, fromLine, fromSt, toSt, dep);
      const rawEnter = leg.departMin - entryBufferMinutes;
      const exitMin = leg.arriveMin + entryBufferMinutes;
      const entry = clampLobbyEntry(rawEnter, exitMin, leg.requiresBefore22Entry);
      return {
        legs: [leg],
        transfers: [],
        transfersCount: 0,
        entryBufferMinutes,
        enterLobbyMin: entry.enterLobbyMin,
        boardFirstTrainMin: leg.departMin,
        arrivePlatformMin: leg.arriveMin,
        exitSurfaceMin: exitMin,
        totalMinutes: entry.totalMinutes,
        deltaFromTargetMin: 0,
        requiresBefore22Entry: entry.requiresBefore22Entry,
        clampedTo22Close: entry.clampedTo22Close,
      };
    });
    return pruneDominatedTrips(direct);
  }

  const oneTransfer = buildOneTransferTrips(
    data,
    dayType,
    lineMap,
    stationById,
    fromSt,
    toSt,
    entryBufferMinutes
  );
  const twoTransfer = buildTwoTransferTrips(
    data,
    dayType,
    lineMap,
    stationById,
    fromSt,
    toSt,
    entryBufferMinutes
  );

  // Annotate 2-transfer options with how many minutes they save vs the same/nearest 1-transfer option
  const LINE_ACCUSATIVE: Record<string, string> = {
    'kholodnohirsko-zavodska': 'Холодногірсько-заводську лінію',
    saltivska: 'Салтівську лінію',
    oleksiivska: 'Олексіївську лінію',
  };

  const directByDep = new Map<number, TripOption>();
  for (const opt of oneTransfer) directByDep.set(opt.boardFirstTrainMin, opt);

  for (const opt2 of twoTransfer) {
    const midLineId = opt2.legs[1]?.line.id ?? '';
    const midLineAcc = LINE_ACCUSATIVE[midLineId] ?? 'іншу лінію';

    const directSameTrain = directByDep.get(opt2.boardFirstTrainMin);
    if (directSameTrain && opt2.exitSurfaceMin < directSameTrain.exitSurfaceMin) {
      const saved = directSameTrain.exitSurfaceMin - opt2.exitSurfaceMin;
      const directHub = directSameTrain.transfers[0]?.fromStation.name;
      opt2.smartHint = directHub
        ? `Через ${midLineAcc} швидше на ${saved} хв, ніж через ст. «${directHub}»`
        : `Через ${midLineAcc} швидше на ${saved} хв`;
    } else if (opt2.legs.length === 3) {
      const directComparable = oneTransfer.find(
        (d) => d.enterLobbyMin <= opt2.enterLobbyMin && d.exitSurfaceMin > opt2.exitSurfaceMin
      );
      if (directComparable) {
        const saved = directComparable.exitSurfaceMin - opt2.exitSurfaceMin;
        opt2.smartHint = `Через ${midLineAcc} швидше на ${saved} хв (2 пересадки)`;
      }
    }
  }

  return pruneDominatedTrips([...oneTransfer, ...twoTransfer]);
}

export interface RouteCalculationResult {
  recommendedIndex: number;
  alternatives: TripOption[]; // Up to 3 options: [earlier, recommended, later]
  afterCloseNotice?: boolean;
}

export function calculateTrips(
  data: ScheduleData,
  dayType: DayType,
  fromId: string,
  toId: string,
  timeMode: TimeMode,
  targetTimeStr: string,
  entryBufferMinutes: number
): RouteCalculationResult | null {
  const all = buildAllCandidateTrips(data, dayType, fromId, toId, entryBufferMinutes);
  if (all.length === 0) return null;

  const targetMin = parseTimeStr(targetTimeStr);

  if (timeMode === 'arriveBy') {
    const annotated = all.map((opt) => ({
      ...opt,
      deltaFromTargetMin: opt.exitSurfaceMin - targetMin,
    }));

    let bestIdx = -1;
    for (let i = 0; i < annotated.length; i++) {
      if (annotated[i].exitSurfaceMin <= targetMin) {
        bestIdx = i;
      }
    }
    if (bestIdx === -1) bestIdx = 0;

    const start = Math.max(0, bestIdx - 1);
    const end = Math.min(annotated.length, bestIdx + 2);
    return {
      recommendedIndex: bestIdx - start,
      alternatives: annotated.slice(start, end),
    };
  } else {
    const annotated = all.map((opt) => ({
      ...opt,
      deltaFromTargetMin: opt.enterLobbyMin - targetMin,
    }));

    let bestIdx = annotated.findIndex((opt) => opt.enterLobbyMin >= targetMin);
    const afterCloseNotice = bestIdx === -1 && targetMin > LOBBY_CLOSE_MIN;
    if (bestIdx === -1) bestIdx = annotated.length - 1;

    const start = Math.max(0, bestIdx - 1);
    const end = Math.min(annotated.length, bestIdx + 2);
    return {
      recommendedIndex: bestIdx - start,
      alternatives: annotated.slice(start, end),
      afterCloseNotice,
    };
  }
}
