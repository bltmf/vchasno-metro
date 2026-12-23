import type { DayType, RouteLeg, ScheduleData, TripOption } from '../types';
import { calculateTrips } from './router';

export interface MapNode {
  id: string;
  stationIds: string[];
  x: number;
  y: number;
  labelSide: 'left' | 'right' | 'bottom';
  hubGradId?: string;
}

export const MAP_NODES: MapNode[] = [
  // Line 1 (Red, x = 303)
  { id: 'kholodna-hora', stationIds: ['kholodna-hora'], x: 303, y: 639.66, labelSide: 'left' },
  { id: 'vokzalna', stationIds: ['vokzalna'], x: 303, y: 703.74, labelSide: 'left' },
  { id: 'tsentralnyi-rynok', stationIds: ['tsentralnyi-rynok'], x: 303, y: 767.83, labelSide: 'left' },
  {
    id: 'hub-maidan',
    stationIds: ['maidan-konstytutsii', 'istorychnyi-muzei'],
    x: 303,
    y: 831.91,
    labelSide: 'left',
    hubGradId: 'vmap-hub-red-blue',
  },
  { id: 'levada', stationIds: ['levada'], x: 303, y: 896, labelSide: 'left' },
  {
    id: 'hub-sportyvna',
    stationIds: ['sportyvna', 'metrobudivnykiv'],
    x: 303,
    y: 960.09,
    labelSide: 'left',
    hubGradId: 'vmap-hub-red-green',
  },
  { id: 'zavodska', stationIds: ['zavodska'], x: 303, y: 1024.17, labelSide: 'left' },
  { id: 'turboatom', stationIds: ['turboatom'], x: 303, y: 1088.26, labelSide: 'left' },
  { id: 'palats-sportu', stationIds: ['palats-sportu'], x: 303, y: 1152.34, labelSide: 'left' },
  { id: 'armiiska', stationIds: ['armiiska'], x: 303, y: 1216.43, labelSide: 'left' },
  { id: 'maselskoho', stationIds: ['maselskoho'], x: 303, y: 1280.52, labelSide: 'left' },
  { id: 'traktornyi-zavod', stationIds: ['traktornyi-zavod'], x: 303, y: 1344.6, labelSide: 'left' },
  { id: 'industrialna', stationIds: ['industrialna'], x: 303, y: 1408.69, labelSide: 'left' },

  // Line 3 (Green, top right x = 525 + diagonal arc)
  { id: 'peremoha', stationIds: ['peremoha'], x: 525, y: 575.57, labelSide: 'right' },
  { id: 'oleksiivska', stationIds: ['oleksiivska'], x: 525, y: 639.66, labelSide: 'right' },
  { id: '23-serpnia', stationIds: ['23-serpnia'], x: 525, y: 703.74, labelSide: 'right' },
  { id: 'botanichnyi-sad', stationIds: ['botanichnyi-sad'], x: 525, y: 767.83, labelSide: 'right' },
  { id: 'naukova', stationIds: ['naukova'], x: 525, y: 831.91, labelSide: 'right' },
  {
    id: 'hub-derzhprom',
    stationIds: ['derzhprom', 'universytet'],
    x: 514.81,
    y: 896,
    labelSide: 'right',
    hubGradId: 'vmap-hub-green-blue',
  },
  {
    id: 'arkhitektora-beketova',
    stationIds: ['arkhitektora-beketova'],
    x: 455.63,
    y: 936.05,
    labelSide: 'bottom',
  },
  {
    id: 'zakhysnykiv-ukrainy',
    stationIds: ['zakhysnykiv-ukrainy'],
    x: 400.13,
    y: 968.1,
    labelSide: 'bottom',
  },

  // Line 2 (Blue, bottom right x = 525)
  { id: 'yaroslava-mudroho', stationIds: ['yaroslava-mudroho'], x: 525, y: 1024.17, labelSide: 'right' },
  { id: 'kyivska', stationIds: ['kyivska'], x: 525, y: 1088.26, labelSide: 'right' },
  {
    id: 'akademika-barabashova',
    stationIds: ['akademika-barabashova'],
    x: 525,
    y: 1152.34,
    labelSide: 'right',
  },
  { id: 'akademika-pavlova', stationIds: ['akademika-pavlova'], x: 525, y: 1216.43, labelSide: 'right' },
  { id: 'studentska', stationIds: ['studentska'], x: 525, y: 1280.52, labelSide: 'right' },
  { id: 'saltivska', stationIds: ['saltivska'], x: 525, y: 1344.6, labelSide: 'right' },
];

export const NODE_BY_STATION: Record<string, MapNode> = {};
for (const node of MAP_NODES) {
  for (const sid of node.stationIds) NODE_BY_STATION[sid] = node;
}

// Exact directed SVG sub-path commands (without leading "M x,y") for curved segments
// Computed via exact De Casteljau split of Вчасно Вертикальная.svg paths (error <= 0.02px)
const SPECIAL_SEGMENTS: Record<string, string> = {
  // Green Line 3 curved segments
  'naukova->derzhprom': 'L 525,863.96 C 525,875.64 521.33,886.80 514.80,896.02',
  'derzhprom->naukova': 'C 521.33,886.80 525,875.64 525,863.96 L 525,831.91',

  'derzhprom->arkhitektora-beketova':
    'C 510.25,902.45 504.31,907.95 497.25,912.02 L 455.63,936.05',
  'arkhitektora-beketova->derzhprom':
    'L 497.25,912.02 C 504.31,907.95 510.25,902.45 514.80,896.02',

  'arkhitektora-beketova->zakhysnykiv-ukrainy': 'L 400.13,968.10',
  'zakhysnykiv-ukrainy->arkhitektora-beketova': 'L 455.63,936.05',

  'zakhysnykiv-ukrainy->metrobudivnykiv':
    'L 386.25,976.11 C 369.08,986.02 347.92,986.02 330.75,976.11 L 303,960.09',
  'metrobudivnykiv->zakhysnykiv-ukrainy':
    'L 330.75,976.11 C 347.92,986.02 369.08,986.02 386.25,976.11 L 400.13,968.10',

  // Blue Line 2 curved segments
  'yaroslava-mudroho->universytet': 'L 525,928.04 C 525,916.36 521.33,905.20 514.80,895.98',
  'universytet->yaroslava-mudroho': 'C 521.33,905.20 525,916.36 525,928.04 L 525,1024.17',

  'universytet->istorychnyi-muzei':
    'C 510.25,889.55 504.31,884.05 497.25,879.98 L 386.25,815.89 C 369.08,805.98 347.92,805.98 330.75,815.89 L 303,831.91',
  'istorychnyi-muzei->universytet':
    'L 330.75,815.89 C 347.92,805.98 369.08,805.98 386.25,815.89 L 497.25,879.98 C 504.31,884.05 510.25,889.55 514.80,895.98',
};

/**
 * Builds an exact directed SVG path string from leg.fromStation -> leg.toStation
 * and collects all station IDs visited along this leg.
 */
export function buildLegGeometry(leg: RouteLeg): { d: string; visitedStationIds: string[] } {
  const stations = leg.line.stations;
  const step = leg.toStation.order > leg.fromStation.order ? 1 : -1;
  const visitedStationIds: string[] = [];

  const startNode = NODE_BY_STATION[leg.fromStation.id];
  const parts: string[] = [`M ${startNode.x},${startNode.y}`];

  for (let idx = leg.fromStation.order; ; idx += step) {
    visitedStationIds.push(stations[idx].id);
    if (idx === leg.toStation.order) break;

    const curId = stations[idx].id;
    const nextId = stations[idx + step].id;
    const key = `${curId}->${nextId}`;
    if (SPECIAL_SEGMENTS[key]) {
      parts.push(SPECIAL_SEGMENTS[key]);
    } else {
      const nextNode = NODE_BY_STATION[nextId];
      parts.push(`L ${nextNode.x},${nextNode.y}`);
    }
  }

  return { d: parts.join(' '), visitedStationIds };
}

/**
 * Finds the best standalone route between any two map nodes (automatically picking
 * the best line if either tapped node is a transfer hub).
 */
export function findBestMapRoute(
  data: ScheduleData,
  dayType: DayType,
  startNode: MapNode,
  endNode: MapNode
): TripOption | null {
  if (startNode.id === endNode.id) return null;

  // Use mid-day reference time (12:00) or current time if during operating hours
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const refTime =
    nowMin >= 6 * 60 && nowMin <= 21 * 60
      ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      : '09:00';

  let best: TripOption | null = null;

  for (const fromId of startNode.stationIds) {
    for (const toId of endNode.stationIds) {
      if (fromId === toId) continue;
      const res = calculateTrips(data, dayType, fromId, toId, 'departAt', refTime, 0);
      if (!res) continue;
      const candidate = res.alternatives[res.recommendedIndex];
      if (!candidate) continue;

      if (
        !best ||
        candidate.transfersCount < best.transfersCount ||
        (candidate.transfersCount === best.transfersCount &&
          candidate.totalMinutes < best.totalMinutes)
      ) {
        best = candidate;
      }
    }
  }

  return best;
}
