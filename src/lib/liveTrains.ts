import type { DayType, ScheduleData } from '../types';
import { NODE_BY_STATION, SPECIAL_SEGMENTS } from './mapGeometry';

export interface LiveTrainMarker {
  key: string;
  lineId: string;
  x: number;
  y: number;
  angleDeg: number;
  isDwelling: boolean;
  speedFactor: number;
  opacity: number;
}

interface SampledPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  dist: number;
}

interface SegmentTrack {
  points: SampledPoint[];
  totalLen: number;
}

// Single clean side-track lane strictly on the non-label side of each line
const SIDE_TRACK_OFFSET = 16.0;
const DWELL_SEC = 20;

const segmentCache = new Map<string, SegmentTrack>();

function cubicPoint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  t: number
): [number, number] {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const x = mt2 * mt * x0 + 3 * mt2 * t * x1 + 3 * mt * t2 * x2 + t2 * t * x3;
  const y = mt2 * mt * y0 + 3 * mt2 * t * y1 + 3 * mt * t2 * y2 + t2 * t * y3;
  return [x, y];
}

function buildSegmentTrack(fromId: string, toId: string): SegmentTrack | null {
  const cacheKey = `${fromId}->${toId}`;
  const cached = segmentCache.get(cacheKey);
  if (cached) return cached;

  const fromNode = NODE_BY_STATION[fromId];
  const toNode = NODE_BY_STATION[toId];
  if (!fromNode || !toNode) return null;

  const rawPts: Array<[number, number]> = [[fromNode.x, fromNode.y]];
  const special = SPECIAL_SEGMENTS[cacheKey];

  let cx = fromNode.x;
  let cy = fromNode.y;

  if (special) {
    for (const m of special.matchAll(/([LC])([^LC]+)/g)) {
      const cmd = m[1];
      const nums = (m[2].match(/-?\d*\.?\d+/g) || []).map(Number);
      if (cmd === 'L' && nums.length >= 2) {
        const tx = nums[0];
        const ty = nums[1];
        const steps = 6;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          rawPts.push([cx + (tx - cx) * u, cy + (ty - cy) * u]);
        }
        cx = tx;
        cy = ty;
      } else if (cmd === 'C' && nums.length >= 6) {
        const [x1, y1, x2, y2, x3, y3] = nums;
        const steps = 24;
        for (let s = 1; s <= steps; s++) {
          rawPts.push(cubicPoint(cx, cy, x1, y1, x2, y2, x3, y3, s / steps));
        }
        cx = x3;
        cy = y3;
      }
    }
  } else {
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      rawPts.push([
        fromNode.x + (toNode.x - fromNode.x) * u,
        fromNode.y + (toNode.y - fromNode.y) * u,
      ]);
    }
  }

  const points: SampledPoint[] = [];
  let totalLen = 0;

  for (let i = 0; i < rawPts.length; i++) {
    const [x, y] = rawPts[i];
    if (i > 0) {
      totalLen += Math.hypot(x - rawPts[i - 1][0], y - rawPts[i - 1][1]);
    }
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    points.push({ x, y, tx: dx / len, ty: dy / len, dist: totalLen });
  }

  const track: SegmentTrack = { points, totalLen };
  segmentCache.set(cacheKey, track);
  return track;
}

function sampleTrack(track: SegmentTrack, u: number): { x: number; y: number; tx: number; ty: number } {
  const clamped = Math.max(0, Math.min(1, u));
  const targetDist = clamped * track.totalLen;
  const pts = track.points;

  if (clamped <= 0) {
    const p = pts[0];
    return { x: p.x, y: p.y, tx: p.tx, ty: p.ty };
  }
  if (clamped >= 1) {
    const p = pts[pts.length - 1];
    return { x: p.x, y: p.y, tx: p.tx, ty: p.ty };
  }

  // Binary search by cumulative distance
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist <= targetDist) lo = mid;
    else hi = mid;
  }

  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1e-6, b.dist - a.dist);
  const f = (targetDist - a.dist) / span;

  const tx = a.tx + (b.tx - a.tx) * f;
  const ty = a.ty + (b.ty - a.ty) * f;
  const tLen = Math.hypot(tx, ty) || 1;

  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: tx / tLen,
    ty: ty / tLen,
  };
}

/**
 * Smooth ease-in-out curve simulating train acceleration out of a station
 * and smooth braking into the next platform.
 */
function easeTrainMotion(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Computes side-offset sign (`normal = (sign * ty, -sign * tx)`) so EVERY train
 * runs along one clean side-track strictly on the non-label side of its line.
 */
function getSideTrackOffset(lineId: string, dir: 1 | -1): { normalSign: 1 | -1; laneOffset: number } {
  if (lineId === 'kholodnohirsko-zavodska') {
    // Labels on LEFT -> open side is RIGHT (+x)
    return { normalSign: dir === 1 ? 1 : -1, laneOffset: SIDE_TRACK_OFFSET };
  }
  if (lineId === 'saltivska') {
    // Labels on RIGHT of shaft & outside arc -> open side is LEFT of shaft & INSIDE central diamond
    return { normalSign: dir === -1 ? 1 : -1, laneOffset: SIDE_TRACK_OFFSET };
  }
  // oleksiivska: labels on RIGHT of shaft & BELOW lower arc -> open side is LEFT of shaft & INSIDE diamond
  return { normalSign: dir === 1 ? -1 : 1, laneOffset: SIDE_TRACK_OFFSET };
}

const LATE_NIGHT_THRESHOLD_SEC = 21 * 3600 + 50 * 60;
const augmentedDepsCache = new Map<string, number[][]>();

/**
 * Builds per-station departure arrays (in seconds) for a line & direction,
 * automatically continuing late-night transfer trains (after 21:50) all the way
 * to the terminus using exact segmentMinutes, while snapping to explicit
 * downstream transfer hub departures with zero duplicates.
 */
function getAugmentedDepartures(
  data: ScheduleData,
  dayType: DayType,
  lineId: string,
  dir: 1 | -1,
  orderedIds: string[]
): number[][] {
  const cacheKey = `${dayType}:${lineId}:${dir}`;
  const cached = augmentedDepsCache.get(cacheKey);
  if (cached) return cached;

  const daySched = data.schedules[dayType];
  const n = orderedIds.length;
  const destTerminalId = orderedIds[n - 1];

  const aug: number[][] = [];
  for (let k = 0; k < n - 1; k++) {
    const raw = daySched?.[orderedIds[k]]?.[destTerminalId] ?? [];
    aug.push(raw.map((e) => e.t * 60));
  }

  for (let k = 0; k < n - 2; k++) {
    const segMin = data.segmentMinutes[`${orderedIds[k]}->${orderedIds[k + 1]}`] ?? 2;
    const segSec = Math.max(60, segMin * 60);
    const curList = aug[k];
    const nextList = aug[k + 1];

    for (const depSec of curList) {
      if (depSec < LATE_NIGHT_THRESHOLD_SEC) continue;
      const estNextSec = depSec + segSec;
      const hasMatch = nextList.some((t) => t >= estNextSec - 90 && t <= estNextSec + 180);
      if (!hasMatch) {
        nextList.push(estNextSec);
      }
    }
    nextList.sort((a, b) => a - b);
  }

  augmentedDepsCache.set(cacheKey, aug);
  return aug;
}

function findMatchingNextDepartureSec(
  nextDepartures: number[] | undefined,
  estArrSec: number,
  isLateNight: boolean
): number {
  if (!nextDepartures || nextDepartures.length === 0) return estArrSec;
  const maxAhead = isLateNight ? 180 : 75;
  let best = estArrSec;
  let bestDiff = maxAhead + 1;
  for (const sec of nextDepartures) {
    const diff = sec - estArrSec;
    if (diff >= -45 && diff <= maxAhead && Math.abs(diff) < bestDiff) {
      bestDiff = Math.abs(diff);
      best = sec;
    }
  }
  return best;
}

export function getTodayDayTypeForTrains(now: Date): DayType {
  const dow = now.getDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
}

export function computeLiveTrains(data: ScheduleData, now: Date): LiveTrainMarker[] {
  const dayType = getTodayDayTypeForTrains(now);
  const daySched = data.schedules[dayType];
  if (!daySched) return [];

  const nowSec =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;

  const trains: LiveTrainMarker[] = [];

  for (const line of data.lines) {
    const stations = line.stations;
    const n = stations.length;
    if (n < 2) continue;

    for (const dir of [1, -1] as const) {
      const ordered = dir === 1 ? stations : [...stations].reverse();
      const orderedIds = ordered.map((s) => s.id);
      const augDeps = getAugmentedDepartures(data, dayType, line.id, dir, orderedIds);
      const { normalSign, laneOffset } = getSideTrackOffset(line.id, dir);

      for (let k = 0; k < n - 1; k++) {
        const cur = ordered[k];
        const next = ordered[k + 1];
        const deps = augDeps[k];
        if (!deps || deps.length === 0) continue;

        const segMin = data.segmentMinutes[`${cur.id}->${next.id}`] ?? 2;
        const segSec = Math.max(60, segMin * 60);
        const prevDeps = k > 0 ? augDeps[k - 1] : undefined;
        const prevSegSec =
          k > 0 ? Math.max(60, (data.segmentMinutes[`${ordered[k - 1].id}->${cur.id}`] ?? 2) * 60) : 0;
        const nextDeps = k < n - 2 ? augDeps[k + 1] : undefined;

        for (let dIdx = 0; dIdx < deps.length; dIdx++) {
          const depSec = deps[dIdx];
          // Fast skip outside active segment window
          if (nowSec < depSec - 30 || nowSec > depSec + segSec + 190) continue;

          const isLateNight = depSec >= LATE_NIGHT_THRESHOLD_SEC;
          const nextDepSec = findMatchingNextDepartureSec(nextDeps, depSec + segSec, isLateNight);
          const runEndSec = Math.max(depSec + 25, nextDepSec - DWELL_SEC);
          const isFinalLeg = k === n - 2;
          const dwellEndSec = isFinalLeg ? runEndSec + 22 : nextDepSec;

          // Determine if this departure originates here (terminus or standalone late transfer train)
          const hasUpstreamFeeder =
            prevDeps?.some((pt) => {
              const arr = pt + prevSegSec;
              return depSec >= arr - 45 && depSec <= arr + (isLateNight ? 180 : 75);
            }) ?? false;

          let u: number | null = null;
          let isDwelling = false;
          let speedFactor = 0;
          let opacity = 1;

          // Case A: Boarding before departure (terminus or mid-line transfer origin)
          if (!hasUpstreamFeeder && nowSec >= depSec - 26 && nowSec < depSec) {
            u = 0;
            isDwelling = true;
            speedFactor = 0;
            opacity = Math.min(1, (nowSec - (depSec - 26)) / 4);
          } else if (nowSec >= depSec && nowSec < runEndSec) {
            // Case B: Running smoothly along tunnel segment
            const raw = (nowSec - depSec) / Math.max(1, runEndSec - depSec);
            u = easeTrainMotion(raw);
            isDwelling = false;
            speedFactor = Math.min(1, Math.sin(Math.PI * raw) * 1.45);
          } else if (nowSec >= runEndSec && nowSec < dwellEndSec) {
            // Case C: Dwelling at destination platform of this segment
            u = 1;
            isDwelling = true;
            speedFactor = 0;
            if (isFinalLeg) {
              opacity = Math.min(1, (dwellEndSec - nowSec) / 4);
            }
          }

          if (u === null || opacity <= 0.02) continue;

          const track = buildSegmentTrack(cur.id, next.id);
          if (!track) continue;

          const sample = sampleTrack(track, u);
          const nx = normalSign * sample.ty;
          const ny = -normalSign * sample.tx;
          const angleDeg = (Math.atan2(sample.ty, sample.tx) * 180) / Math.PI;

          trains.push({
            key: `${line.id}-${dir}-${k}-${Math.round(depSec)}`,
            lineId: line.id,
            x: sample.x + nx * laneOffset,
            y: sample.y + ny * laneOffset,
            angleDeg,
            isDwelling,
            speedFactor,
            opacity,
          });
        }
      }
    }
  }

  return trains;
}
