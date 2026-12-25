import type { DayType, RouteLeg, ScheduleData, TripOption } from '../types';
import { kyivNow } from './kyivTime';
import { calculateTrips } from './router';

export interface PlaqueBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapNode {
  id: string;
  stationIds: string[];
  x: number;
  y: number;
  labelSide: 'left' | 'right' | 'bottom';
  hubGradId?: string;
  /** Bounding box in SVG coords (viewBox="96 552 648 884") covering station mark + label */
  plaque: PlaqueBox;
}

export const MAP_VIEWBOX = { x: 96, y: 552, w: 648, h: 884 };

export const MAP_NODES: MapNode[] = [
  // Line 1 (Red, x = 303)
  {
    id: 'kholodna-hora',
    stationIds: ['kholodna-hora'],
    x: 303,
    y: 639.66,
    labelSide: 'left',
    plaque: { x: 158, y: 622, w: 164, h: 35 },
  },
  {
    id: 'vokzalna',
    stationIds: ['vokzalna'],
    x: 303,
    y: 703.74,
    labelSide: 'left',
    plaque: { x: 183, y: 686, w: 135, h: 35 },
  },
  {
    id: 'tsentralnyi-rynok',
    stationIds: ['tsentralnyi-rynok'],
    x: 303,
    y: 767.83,
    labelSide: 'left',
    plaque: { x: 158, y: 744, w: 160, h: 48 },
  },
  {
    id: 'hub-maidan',
    stationIds: ['maidan-konstytutsii', 'istorychnyi-muzei'],
    x: 303,
    y: 831.91,
    labelSide: 'left',
    hubGradId: 'vmap-hub-red-blue',
    plaque: { x: 104, y: 809, w: 222, h: 48 },
  },
  {
    id: 'levada',
    stationIds: ['levada'],
    x: 303,
    y: 896,
    labelSide: 'left',
    plaque: { x: 211, y: 878, w: 107, h: 35 },
  },
  {
    id: 'hub-sportyvna',
    stationIds: ['sportyvna', 'metrobudivnykiv'],
    x: 303,
    y: 960.09,
    labelSide: 'left',
    hubGradId: 'vmap-hub-red-green',
    plaque: { x: 140, y: 936, w: 186, h: 48 },
  },
  {
    id: 'zavodska',
    stationIds: ['zavodska'],
    x: 303,
    y: 1024.17,
    labelSide: 'left',
    plaque: { x: 185, y: 1007, w: 133, h: 35 },
  },
  {
    id: 'turboatom',
    stationIds: ['turboatom'],
    x: 303,
    y: 1088.26,
    labelSide: 'left',
    plaque: { x: 182, y: 1071, w: 136, h: 35 },
  },
  {
    id: 'palats-sportu',
    stationIds: ['palats-sportu'],
    x: 303,
    y: 1152.34,
    labelSide: 'left',
    plaque: { x: 154, y: 1135, w: 164, h: 35 },
  },
  {
    id: 'armiiska',
    stationIds: ['armiiska'],
    x: 303,
    y: 1216.43,
    labelSide: 'left',
    plaque: { x: 184, y: 1199, w: 134, h: 35 },
  },
  {
    id: 'maselskoho',
    stationIds: ['maselskoho'],
    x: 303,
    y: 1280.52,
    labelSide: 'left',
    plaque: { x: 158, y: 1257, w: 160, h: 48 },
  },
  {
    id: 'traktornyi-zavod',
    stationIds: ['traktornyi-zavod'],
    x: 303,
    y: 1344.6,
    labelSide: 'left',
    plaque: { x: 171, y: 1321, w: 147, h: 48 },
  },
  {
    id: 'industrialna',
    stationIds: ['industrialna'],
    x: 303,
    y: 1408.69,
    labelSide: 'left',
    plaque: { x: 154, y: 1391, w: 168, h: 35 },
  },

  // Line 3 (Green, top right x = 525 + diagonal arc)
  {
    id: 'peremoha',
    stationIds: ['peremoha'],
    x: 525,
    y: 575.57,
    labelSide: 'right',
    plaque: { x: 506, y: 558, w: 134, h: 35 },
  },
  {
    id: 'oleksiivska',
    stationIds: ['oleksiivska'],
    x: 525,
    y: 639.66,
    labelSide: 'right',
    plaque: { x: 510, y: 622, w: 152, h: 35 },
  },
  {
    id: '23-serpnia',
    stationIds: ['23-serpnia'],
    x: 525,
    y: 703.74,
    labelSide: 'right',
    plaque: { x: 510, y: 686, w: 134, h: 35 },
  },
  {
    id: 'botanichnyi-sad',
    stationIds: ['botanichnyi-sad'],
    x: 525,
    y: 767.83,
    labelSide: 'right',
    plaque: { x: 510, y: 750, w: 184, h: 35 },
  },
  {
    id: 'naukova',
    stationIds: ['naukova'],
    x: 525,
    y: 831.91,
    labelSide: 'right',
    plaque: { x: 510, y: 814, w: 120, h: 35 },
  },
  {
    id: 'hub-derzhprom',
    stationIds: ['derzhprom', 'universytet'],
    x: 514.81,
    y: 896,
    labelSide: 'right',
    hubGradId: 'vmap-hub-green-blue',
    plaque: { x: 494, y: 872, w: 164, h: 48 },
  },
  {
    id: 'arkhitektora-beketova',
    stationIds: ['arkhitektora-beketova'],
    x: 455.63,
    y: 936.05,
    labelSide: 'bottom',
    plaque: { x: 444, y: 924, w: 222, h: 47 },
  },
  {
    id: 'zakhysnykiv-ukrainy',
    stationIds: ['zakhysnykiv-ukrainy'],
    x: 400.13,
    y: 968.1,
    labelSide: 'bottom',
    plaque: { x: 386, y: 956, w: 130, h: 62 },
  },

  // Line 2 (Blue, bottom right x = 525)
  {
    id: 'yaroslava-mudroho',
    stationIds: ['yaroslava-mudroho'],
    x: 525,
    y: 1024.17,
    labelSide: 'right',
    plaque: { x: 510, y: 1007, w: 204, h: 35 },
  },
  {
    id: 'kyivska',
    stationIds: ['kyivska'],
    x: 525,
    y: 1088.26,
    labelSide: 'right',
    plaque: { x: 510, y: 1071, w: 118, h: 35 },
  },
  {
    id: 'akademika-barabashova',
    stationIds: ['akademika-barabashova'],
    x: 525,
    y: 1152.34,
    labelSide: 'right',
    plaque: { x: 510, y: 1129, w: 162, h: 48 },
  },
  {
    id: 'akademika-pavlova',
    stationIds: ['akademika-pavlova'],
    x: 525,
    y: 1216.43,
    labelSide: 'right',
    plaque: { x: 510, y: 1193, w: 144, h: 48 },
  },
  {
    id: 'studentska',
    stationIds: ['studentska'],
    x: 525,
    y: 1280.52,
    labelSide: 'right',
    plaque: { x: 510, y: 1263, w: 152, h: 35 },
  },
  {
    id: 'saltivska',
    stationIds: ['saltivska'],
    x: 525,
    y: 1344.6,
    labelSide: 'right',
    plaque: { x: 506, y: 1327, w: 146, h: 35 },
  },
];

export const NODE_BY_STATION: Record<string, MapNode> = {};
for (const node of MAP_NODES) {
  for (const sid of node.stationIds) NODE_BY_STATION[sid] = node;
}

export const SPECIAL_SEGMENTS: Record<string, string> = {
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

  'yaroslava-mudroho->universytet': 'L 525,928.04 C 525,916.36 521.33,905.20 514.80,895.98',
  'universytet->yaroslava-mudroho': 'C 521.33,905.20 525,916.36 525,928.04 L 525,1024.17',

  'universytet->istorychnyi-muzei':
    'C 510.25,889.55 504.31,884.05 497.25,879.98 L 386.25,815.89 C 369.08,805.98 347.92,805.98 330.75,815.89 L 303,831.91',
  'istorychnyi-muzei->universytet':
    'L 330.75,815.89 C 347.92,805.98 369.08,805.98 386.25,815.89 L 497.25,879.98 C 504.31,884.05 510.25,889.55 514.80,895.98',
};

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

export function findBestMapRoute(
  data: ScheduleData,
  dayType: DayType,
  startNode: MapNode,
  endNode: MapNode
): TripOption | null {
  if (startNode.id === endNode.id) return null;

  const now = kyivNow();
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
