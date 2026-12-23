import { useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw, X } from 'lucide-react';
import verticalSvgRaw from '../assets/map-vertical.svg?raw';
import type { DayType, ScheduleData } from '../types';
import {
  MAP_NODES,
  MAP_VIEWBOX,
  NODE_BY_STATION,
  buildLegGeometry,
  findBestMapRoute,
  type MapNode,
} from '../lib/mapGeometry';
import { STATION_TICKS } from '../lib/stationTicks';
import { MAP_DECOR_ICONS } from '../lib/mapDecorations';
import { hapticImpact, hapticSelect } from '../lib/telegram';

interface MapTabProps {
  data: ScheduleData | null;
  dayType: DayType;
}

interface PlacedDecor {
  key: string;
  icon: keyof typeof MAP_DECOR_ICONS;
  kind: 'landmark' | 'terminal';
  x: number;
  y: number;
  w: number;
  h: number;
}

// Carefully placed in clean whitespace opposite each station's text label (zero overlap)
const MAP_DECORATIONS: PlacedDecor[] = [
  // Bus terminals / stations (no text, exact icon from Вестибюль.svg)
  { key: 'bus-kholodna', icon: 'busTerminal', kind: 'terminal', x: 322, y: 631, w: 17, h: 17 },
  { key: 'bus-tsentr', icon: 'busTerminal', kind: 'terminal', x: 320, y: 759, w: 17, h: 17 },
  { key: 'bus-levada', icon: 'busTerminal', kind: 'terminal', x: 320, y: 887, w: 17, h: 17 },
  { key: 'bus-traktor', icon: 'busTerminal', kind: 'terminal', x: 320, y: 1336, w: 17, h: 17 },
  { key: 'bus-industr', icon: 'busTerminal', kind: 'terminal', x: 322, y: 1400, w: 17, h: 17 },
  { key: 'bus-saltivska', icon: 'busTerminal', kind: 'terminal', x: 488, y: 1336, w: 17, h: 17 },

  // Authentic landmark silhouettes from Вестибюль.svg
  { key: 'lm-vokzal', icon: 'railwayStation', kind: 'landmark', x: 320, y: 692, w: 54, h: 22 },
  { key: 'lm-cathedral', icon: 'cathedral', kind: 'landmark', x: 344, y: 750, w: 20, h: 32 },
  { key: 'lm-spire', icon: 'spireHouse', kind: 'landmark', x: 325, y: 842, w: 36, h: 25 },
  { key: 'lm-metalist', icon: 'metalistStadium', kind: 'landmark', x: 326, y: 996, w: 52, h: 15 },
  { key: 'lm-palats', icon: 'palatsSportu', kind: 'landmark', x: 320, y: 1144, w: 58, h: 15 },
  { key: 'lm-mirror', icon: 'mirrorStream', kind: 'landmark', x: 492, y: 828, w: 15, h: 38 },
  { key: 'lm-lovers', icon: 'loversArch', kind: 'landmark', x: 432, y: 896, w: 34, h: 19 },
  { key: 'lm-khemz', icon: 'khemzPalace', kind: 'landmark', x: 376, y: 930, w: 34, h: 17 },
  { key: 'lm-students', icon: 'studentsPalace', kind: 'landmark', x: 472, y: 1009, w: 36, h: 29 },
];

function plaqueToPercentStyle(node: MapNode): React.CSSProperties {
  const { x, y, w, h } = node.plaque;
  return {
    left: `${((x - MAP_VIEWBOX.x) / MAP_VIEWBOX.w) * 100}%`,
    top: `${((y - MAP_VIEWBOX.y) / MAP_VIEWBOX.h) * 100}%`,
    width: `${(w / MAP_VIEWBOX.w) * 100}%`,
    height: `${(h / MAP_VIEWBOX.h) * 100}%`,
  };
}

export function MapTab({ data, dayType }: MapTabProps) {
  const [startNodeId, setStartNodeId] = useState<string | null>(null);
  const [endNodeId, setEndNodeId] = useState<string | null>(null);
  const [routeAnimKey, setRouteAnimKey] = useState<number>(0);

  const stationNameById = useMemo(() => {
    const m = new Map<string, string>();
    if (!data) return m;
    for (const l of data.lines) {
      for (const s of l.stations) m.set(s.id, s.name);
    }
    return m;
  }, [data]);

  const startNode = useMemo(
    () => MAP_NODES.find((n) => n.id === startNodeId) ?? null,
    [startNodeId]
  );
  const endNode = useMemo(() => MAP_NODES.find((n) => n.id === endNodeId) ?? null, [endNodeId]);

  const trip = useMemo(() => {
    if (!data || !startNode || !endNode) return null;
    return findBestMapRoute(data, dayType, startNode, endNode);
  }, [data, dayType, startNode, endNode]);

  const routeVisual = useMemo(() => {
    if (!trip) return null;

    const legs: Array<{
      d: string;
      color: string;
      delayMs: number;
      durationMs: number;
    }> = [];

    const stationRevealMs = new Map<string, number>();
    const hubRevealMs = new Map<string, number>();

    let cursorMs = 60;
    for (const leg of trip.legs) {
      const { d, visitedStationIds } = buildLegGeometry(leg);
      const stops = Math.max(1, visitedStationIds.length - 1);
      const durationMs = Math.max(280, stops * 115);

      legs.push({
        d,
        color: leg.line.color,
        delayMs: cursorMs,
        durationMs,
      });

      visitedStationIds.forEach((sid, idx) => {
        const tMs = Math.round(cursorMs + (idx / stops) * durationMs);
        const prev = stationRevealMs.get(sid);
        if (prev === undefined || tMs < prev) {
          stationRevealMs.set(sid, tMs);
        }
        const node = NODE_BY_STATION[sid];
        if (node?.hubGradId) {
          const prevHub = hubRevealMs.get(node.id);
          if (prevHub === undefined || tMs < prevHub) {
            hubRevealMs.set(node.id, tMs);
          }
        }
      });

      cursorMs += durationMs + 45;
    }

    for (const [hubId, tMs] of hubRevealMs.entries()) {
      const hubNode = MAP_NODES.find((n) => n.id === hubId);
      if (hubNode) {
        for (const sid of hubNode.stationIds) {
          const prev = stationRevealMs.get(sid);
          if (prev === undefined || tMs < prev) stationRevealMs.set(sid, tMs);
        }
      }
    }

    const activeTicks = Array.from(stationRevealMs.entries())
      .filter(([sid]) => Boolean(STATION_TICKS[sid]))
      .map(([sid, revealMs]) => ({
        id: sid,
        geom: STATION_TICKS[sid],
        revealMs,
      }));

    const activeHubs = Array.from(hubRevealMs.entries())
      .map(([hubId, revealMs]) => ({
        node: MAP_NODES.find((n) => n.id === hubId)!,
        revealMs,
      }))
      .filter((item) => Boolean(item.node));

    return {
      legs,
      stationRevealMs,
      activeTicks,
      activeHubs,
      endRevealMs: Math.max(0, cursorMs - 45),
    };
  }, [trip]);

  const routeRevealCss = useMemo(() => {
    if (!routeVisual) return '';
    const rules: string[] = [];
    const k = routeAnimKey;

    rules.push(`
      @keyframes vmapWakeLabel_${k} {
        from { fill: var(--vmap-gray-text); }
        to { fill: var(--vmap-label-vivid); }
      }
      @keyframes vmapWakeRed_${k} {
        from { fill: var(--vmap-gray-text); }
        to { fill: var(--vmap-red-text); }
      }
      @keyframes vmapWakeBlue_${k} {
        from { fill: var(--vmap-gray-text); }
        to { fill: var(--vmap-blue-text); }
      }
      @keyframes vmapWakeGreen_${k} {
        from { fill: var(--vmap-gray-text); }
        to { fill: var(--vmap-green-text); }
      }
    `);

    for (const [sid, ms] of routeVisual.stationRevealMs.entries()) {
      rules.push(`
        .vmap-stage.has-route .vmap-svg .vmap-label[data-st~="${sid}"]:not(.cls-62) {
          animation: vmapWakeLabel_${k} 180ms ease ${ms}ms both !important;
        }
        .vmap-stage.has-route .vmap-svg .vmap-label[data-st~="${sid}"] .cls-37 {
          animation: vmapWakeRed_${k} 180ms ease ${ms}ms both !important;
        }
        .vmap-stage.has-route .vmap-svg .vmap-label[data-st~="${sid}"] .cls-52 {
          animation: vmapWakeBlue_${k} 180ms ease ${ms}ms both !important;
        }
        .vmap-stage.has-route .vmap-svg .vmap-label[data-st~="${sid}"] .cls-164 {
          animation: vmapWakeGreen_${k} 180ms ease ${ms}ms both !important;
        }
      `);
    }

    return rules.join('\n');
  }, [routeVisual, routeAnimKey]);

  const handleTapNode = (node: MapNode) => {
    if (!startNodeId) {
      hapticSelect();
      setStartNodeId(node.id);
      setEndNodeId(null);
      return;
    }

    if (startNodeId === node.id && !endNodeId) {
      hapticSelect();
      setStartNodeId(null);
      return;
    }

    if (!endNodeId) {
      hapticImpact('medium');
      setEndNodeId(node.id);
      setRouteAnimKey((k) => k + 1);
      return;
    }

    hapticSelect();
    setStartNodeId(node.id);
    setEndNodeId(null);
  };

  const handleSwap = () => {
    if (!startNodeId || !endNodeId) return;
    hapticImpact('light');
    setStartNodeId(endNodeId);
    setEndNodeId(startNodeId);
    setRouteAnimKey((k) => k + 1);
  };

  const handleReset = () => {
    hapticSelect();
    setStartNodeId(null);
    setEndNodeId(null);
  };

  const getNodeLabel = (node: MapNode | null): string => {
    if (!node) return '';
    return node.stationIds.map((id) => stationNameById.get(id) ?? id).join(' / ');
  };

  const startStationLabel = trip
    ? trip.legs[0]?.fromStation.name ?? getNodeLabel(startNode)
    : getNodeLabel(startNode);
  const endStationLabel = trip
    ? trip.legs[trip.legs.length - 1]?.toStation.name ?? getNodeLabel(endNode)
    : getNodeLabel(endNode);

  return (
    <div className="vmap-standalone">
      {routeRevealCss && <style>{routeRevealCss}</style>}

      {/* Viewport-fitted vertical map — never causes overflow/scroll */}
      <div className="vmap-stage-wrap">
        <div className={`vmap-stage ${routeVisual ? 'has-route' : ''}`}>
        {/* Layer 0: Liquid Glass plaques BEHIND selected start & end stations + labels */}
        <div className="vmap-plaque-layer" aria-hidden="true">
          {startNode && (
            <div
              key={`plaque-start-${startNode.id}`}
              className="vmap-glass-plaque"
              style={plaqueToPercentStyle(startNode)}
            />
          )}
          {endNode && (
            <div
              key={`plaque-end-${endNode.id}-${routeAnimKey}`}
              className="vmap-glass-plaque"
              style={{
                ...plaqueToPercentStyle(endNode),
                animationDelay: routeVisual
                  ? `${Math.max(0, routeVisual.endRevealMs - 80)}ms`
                  : '0ms',
              }}
            />
          )}
        </div>

        {/* Layer 0.5: Authentic decorative landmarks & bus terminal icons from Вестибюль.svg */}
        <svg className="vmap-decor-layer" viewBox="96 552 648 884" aria-hidden="true">
          {MAP_DECORATIONS.map((dec) => {
            const g = MAP_DECOR_ICONS[dec.icon];
            if (!g) return null;
            return (
              <svg
                key={dec.key}
                x={dec.x}
                y={dec.y}
                width={dec.w}
                height={dec.h}
                viewBox={g.viewBox}
                className={dec.kind === 'terminal' ? 'vmap-decor-terminal' : 'vmap-decor-landmark'}
              >
                {g.paths.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </svg>
            );
          })}
        </svg>

        {/* Layer 1: Base vertical vector map */}
        <div
          className="vmap-layer"
          dangerouslySetInnerHTML={{ __html: verticalSvgRaw }}
          aria-hidden="true"
        />

        {/* Layer 2: Synchronized animated route strokes, ticks, transfer hubs + hit targets */}
        <svg
          className="vmap-overlay"
          viewBox="96 552 648 884"
          role="img"
          aria-label="Інтерактивна схема харківського метрополітену"
        >
          <defs>
            <linearGradient id="ov-hub-red-blue" x1="0%" y1="75%" x2="100%" y2="25%">
              <stop offset="18%" stopColor="#d32c33" />
              <stop offset="82%" stopColor="#0d79af" />
            </linearGradient>
            <linearGradient id="ov-hub-red-green" x1="0%" y1="25%" x2="100%" y2="75%">
              <stop offset="18%" stopColor="#d32c33" />
              <stop offset="82%" stopColor="#00914d" />
            </linearGradient>
            <linearGradient id="ov-hub-green-blue" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="18%" stopColor="#00914d" />
              <stop offset="82%" stopColor="#0d79af" />
            </linearGradient>
          </defs>

          {routeVisual && (
            <g key={routeAnimKey}>
              {routeVisual.legs.map((leg, idx) => (
                <path
                  key={`leg-${idx}`}
                  d={leg.d}
                  fill="none"
                  stroke={leg.color}
                  strokeWidth={8.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pathLength={100}
                  className="vmap-route-stroke"
                  style={{
                    animationDelay: `${leg.delayMs}ms`,
                    animationDuration: `${leg.durationMs}ms`,
                  }}
                />
              ))}

              {routeVisual.activeTicks.map(({ id, geom, revealMs }) => (
                <rect
                  key={`tick-${id}`}
                  x={geom.x}
                  y={geom.y}
                  width={geom.width}
                  height={geom.height}
                  fill={geom.color}
                  transform={geom.transform}
                  className="vmap-sync-reveal"
                  style={{ animationDelay: `${revealMs}ms` }}
                />
              ))}

              {routeVisual.activeHubs.map(({ node: hub, revealMs }) => {
                const gradMap: Record<string, string> = {
                  'vmap-hub-red-blue': 'ov-hub-red-blue',
                  'vmap-hub-red-green': 'ov-hub-red-green',
                  'vmap-hub-green-blue': 'ov-hub-green-blue',
                };
                const grad = gradMap[hub.hubGradId ?? ''] ?? 'ov-hub-red-blue';
                return (
                  <g
                    key={`active-hub-${hub.id}`}
                    className="vmap-sync-reveal"
                    style={{ animationDelay: `${revealMs}ms` }}
                  >
                    <circle className="vmap-hub-outer" cx={hub.x} cy={hub.y} r="13.2" />
                    <circle className="vmap-hub-gap" cx={hub.x} cy={hub.y} r="9.6" />
                    <circle cx={hub.x} cy={hub.y} r="6.7" fill={`url(#${grad})`} />
                  </g>
                );
              })}
            </g>
          )}

          {MAP_NODES.map((node) => (
            <rect
              key={`hit-${node.id}`}
              x={node.plaque.x - 4}
              y={node.plaque.y - 4}
              width={node.plaque.w + 8}
              height={node.plaque.h + 8}
              rx={12}
              fill="transparent"
              className="vmap-hotspot"
              onClick={() => handleTapNode(node)}
            />
          ))}
        </svg>
        </div>
      </div>

      {/* Fixed-height bottom slot so selecting stations NEVER shifts layout or adds vertical scroll */}
      <div className="vmap-bar-slot">
        {startNode ? (
          <div className="vmap-route-bar glass-card">
            <div className="vmap-route-bar-info">
              {trip ? (
                <>
                  <div className="vmap-route-bar-title">
                    {startStationLabel} → {endStationLabel}
                  </div>
                  <div className="vmap-route-bar-sub">
                    ~{trip.totalMinutes} хв ·{' '}
                    {trip.transfersCount === 0
                      ? 'без пересадок'
                      : trip.transfersCount === 1
                        ? '1 пересадка'
                        : '2 пересадки'}
                  </div>
                </>
              ) : (
                <>
                  <div className="vmap-route-bar-title">{startStationLabel} → …</div>
                  <div className="vmap-route-bar-sub">Оберіть кінцеву станцію на схемі</div>
                </>
              )}
            </div>

            <div className="vmap-route-bar-actions">
              {trip && (
                <button
                  type="button"
                  className="vmap-mini-btn"
                  onClick={handleSwap}
                  aria-label="Поміняти місцями"
                >
                  <ArrowUpDown size={15} />
                </button>
              )}
              <button
                type="button"
                className="vmap-mini-btn"
                onClick={handleReset}
                aria-label="Скинути маршрут"
              >
                {trip ? <RotateCcw size={15} /> : <X size={15} />}
              </button>
            </div>
          </div>
        ) : (
          <div className="vmap-idle-hint">Торкніться двох станцій, щоб побудувати маршрут</div>
        )}
      </div>
    </div>
  );
}
