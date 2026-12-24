import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, RotateCcw, TrainFront, X } from 'lucide-react';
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
import { computeLiveTrains, type LiveTrainMarker } from '../lib/liveTrains';
import { hapticImpact, hapticSelect } from '../lib/telegram';
import { StationInfoModal } from './StationInfoModal';

interface MapTabProps {
  data: ScheduleData | null;
  dayType: DayType;
}

interface PlacedTerminal {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Authentic bus terminal icons (no text labels) from Вестибюль.svg
// Positioned cleanly clear of the side-track train lanes
const BUS_TERMINAL_MARKS: PlacedTerminal[] = [
  { key: 'bus-kholodna', x: 330, y: 631, w: 17, h: 17 },
  { key: 'bus-tsentr', x: 330, y: 759, w: 17, h: 17 },
  { key: 'bus-levada', x: 330, y: 887, w: 17, h: 17 },
  { key: 'bus-traktor', x: 330, y: 1336, w: 17, h: 17 },
  { key: 'bus-industr', x: 330, y: 1400, w: 17, h: 17 },
  { key: 'bus-saltivska', x: 480, y: 1336, w: 17, h: 17 },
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
  const [selection, setSelection] = useState<{ startId: string | null; endId: string | null }>({
    startId: null,
    endId: null,
  });
  const startNodeId = selection.startId;
  const endNodeId = selection.endId;
  const [routeAnimKey, setRouteAnimKey] = useState<number>(0);

  // Double-tap station inspection + smooth map zoom target
  const [inspectedNode, setInspectedNode] = useState<MapNode | null>(null);
  const [preferredStationId, setPreferredStationId] = useState<string | null>(null);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  // Live schedule-driven trains toggle (persisted, ON by default)
  const [showTrains, setShowTrains] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('vchasno_show_trains');
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return true;
  });
  const [liveTrains, setLiveTrains] = useState<LiveTrainMarker[]>([]);

  const pendingTapRef = useRef<{ node: MapNode; timer: number } | null>(null);

  useEffect(() => {
    return () => {
      if (pendingTapRef.current) {
        window.clearTimeout(pendingTapRef.current.timer);
      }
    };
  }, []);

  // Real-time schedule-based train position loop (~18 Hz for silky smooth, battery-light motion)
  useEffect(() => {
    if (!showTrains || !data || inspectedNode) {
      if (!showTrains) setLiveTrains([]);
      return;
    }

    let rafId = 0;
    let lastTick = 0;

    const update = (nowMs: number) => {
      if (!document.hidden && (lastTick === 0 || nowMs - lastTick >= 55)) {
        lastTick = nowMs;
        setLiveTrains(computeLiveTrains(data, new Date()));
      }
      rafId = requestAnimationFrame(update);
    };

    setLiveTrains(computeLiveTrains(data, new Date()));
    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [showTrains, data, inspectedNode]);

  const toggleShowTrains = () => {
    hapticSelect();
    setShowTrains((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vchasno_show_trains', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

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

  const commitSingleTap = (node: MapNode) => {
    setSelection((prev) => {
      if (!prev.startId) {
        hapticSelect();
        return { startId: node.id, endId: null };
      }

      if (prev.startId === node.id && !prev.endId) {
        hapticSelect();
        return { startId: null, endId: null };
      }

      if (!prev.endId) {
        hapticImpact('medium');
        setRouteAnimKey((k) => k + 1);
        return { startId: prev.startId, endId: node.id };
      }

      hapticSelect();
      return { startId: node.id, endId: null };
    });
  };

  const openStationInfo = (node: MapNode, stationId?: string) => {
    hapticImpact('medium');
    const px = ((node.x - MAP_VIEWBOX.x) / MAP_VIEWBOX.w) * 100;
    const py = ((node.y - MAP_VIEWBOX.y) / MAP_VIEWBOX.h) * 100;
    setZoomOrigin({ x: px, y: py });
    setPreferredStationId(stationId ?? node.stationIds[0] ?? null);
    setInspectedNode(node);
  };

  const handleNavigateStation = (stationId: string) => {
    const targetNode = NODE_BY_STATION[stationId];
    if (!targetNode) return;
    const px = ((targetNode.x - MAP_VIEWBOX.x) / MAP_VIEWBOX.w) * 100;
    const py = ((targetNode.y - MAP_VIEWBOX.y) / MAP_VIEWBOX.h) * 100;
    setZoomOrigin({ x: px, y: py });
    setPreferredStationId(stationId);
    setInspectedNode(targetNode);
  };

  const handleTapNode = (node: MapNode) => {
    const pending = pendingTapRef.current;

    // Second tap on the SAME station within 260ms -> zoom in + open station info
    if (pending && pending.node.id === node.id) {
      window.clearTimeout(pending.timer);
      pendingTapRef.current = null;
      openStationInfo(node);
      return;
    }

    // If another station had a pending single tap, commit it immediately
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingTapRef.current = null;
      commitSingleTap(pending.node);
    }

    const timer = window.setTimeout(() => {
      pendingTapRef.current = null;
      commitSingleTap(node);
    }, 240);

    pendingTapRef.current = { node, timer };
  };

  const handleSwap = () => {
    setSelection((prev) => {
      if (!prev.startId || !prev.endId) return prev;
      hapticImpact('light');
      setRouteAnimKey((k) => k + 1);
      return { startId: prev.endId, endId: prev.startId };
    });
  };

  const handleReset = () => {
    hapticSelect();
    setSelection({ startId: null, endId: null });
  };

  const getNodeLabel = (node: MapNode | null): string => {
    if (!node) return '';
    return node.stationIds.map((id) => stationNameById.get(id) ?? id).join(' / ');
  };

  const activeRouteLineIds = useMemo(() => {
    if (!trip) return null;
    return new Set(trip.legs.map((l) => l.line.id));
  }, [trip]);

  const startStationLabel = trip
    ? trip.legs[0]?.fromStation.name ?? getNodeLabel(startNode)
    : getNodeLabel(startNode);
  const endStationLabel = trip
    ? trip.legs[trip.legs.length - 1]?.toStation.name ?? getNodeLabel(endNode)
    : getNodeLabel(endNode);

  const stageZoomStyle: React.CSSProperties = {
    transformOrigin: `${zoomOrigin.x.toFixed(2)}% ${zoomOrigin.y.toFixed(2)}%`,
    transform: inspectedNode
      ? `translate3d(${((50 - zoomOrigin.x) * 0.35).toFixed(2)}%, ${(
          (42 - zoomOrigin.y) *
          0.35
        ).toFixed(2)}%, 0) scale(2.45)`
      : 'translate3d(0, 0, 0) scale(1)',
  };

  const busIcon = MAP_DECOR_ICONS.busTerminal;

  return (
    <div className="vmap-standalone">
      {routeRevealCss && <style>{routeRevealCss}</style>}

      {/* Viewport-fitted vertical map — never causes overflow/scroll */}
      <div className="vmap-stage-wrap">
        <div
          className={`vmap-stage ${routeVisual ? 'has-route' : ''} ${
            inspectedNode ? 'is-zoomed' : ''
          }`}
          style={stageZoomStyle}
        >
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

          {/* Layer 0.5: Bus terminal icons only (landmarks moved to double-tap station card) */}
          {busIcon && (
            <svg className="vmap-decor-layer" viewBox="96 552 648 884" aria-hidden="true">
              {BUS_TERMINAL_MARKS.map((mark) => (
                <svg
                  key={mark.key}
                  x={mark.x}
                  y={mark.y}
                  width={mark.w}
                  height={mark.h}
                  viewBox={busIcon.viewBox}
                  className="vmap-decor-terminal"
                >
                  {busIcon.paths.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                </svg>
              ))}
            </svg>
          )}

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
              <linearGradient id="vmap-train-trail-grad" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" style={{ stopColor: 'var(--vmap-train-body)' }} stopOpacity="0" />
                <stop
                  offset="55%"
                  style={{ stopColor: 'var(--vmap-train-body)' }}
                  stopOpacity="0.32"
                />
                <stop
                  offset="100%"
                  style={{ stopColor: 'var(--vmap-train-body)' }}
                  stopOpacity="0.78"
                />
              </linearGradient>
              <linearGradient id="vmap-train-trail-halo" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" style={{ stopColor: 'var(--vmap-train-body)' }} stopOpacity="0" />
                <stop
                  offset="100%"
                  style={{ stopColor: 'var(--vmap-train-body)' }}
                  stopOpacity="0.36"
                />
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

            {/* Live schedule-driven bullet-capsule trains with neon motion trail */}
            {showTrains && liveTrains.length > 0 && (
              <g className="vmap-trains-layer" aria-hidden="true">
                {liveTrains.map((tr) => {
                  const dimmed = Boolean(activeRouteLineIds && !activeRouteLineIds.has(tr.lineId));
                  const trailLen = 28 * tr.speedFactor;
                  return (
                    <g
                      key={tr.key}
                      transform={`translate(${tr.x.toFixed(1)}, ${tr.y.toFixed(1)}) rotate(${tr.angleDeg.toFixed(1)})`}
                      className={`vmap-train ${tr.isDwelling ? 'is-dwell' : ''}`}
                      style={{ opacity: dimmed ? tr.opacity * 0.22 : tr.opacity }}
                    >
                      {/* Light neon motion wake trailing behind while moving */}
                      {trailLen > 1.5 && (
                        <g style={{ opacity: tr.speedFactor }}>
                          <path
                            d={`M -5.5,-4.8 L ${(-5.5 - trailLen * 1.15).toFixed(1)},-0.6 L ${(-5.5 - trailLen * 1.15).toFixed(1)},0.6 L -5.5,4.8 Z`}
                            fill="url(#vmap-train-trail-halo)"
                          />
                          <path
                            d={`M -5.2,-2.7 L ${(-5.2 - trailLen).toFixed(1)},-0.3 L ${(-5.2 - trailLen).toFixed(1)},0.3 L -5.2,2.7 Z`}
                            fill="url(#vmap-train-trail-grad)"
                          />
                        </g>
                      )}

                      {/* Soft vector neon glow halo matching bullet silhouette */}
                      <path
                        className="vmap-train-glow"
                        d="M -4.6,-6.2 L 2.2,-6.2 C 5.0,-6.2 7.4,-4.4 11.4,-1.0 Q 12.6,0 11.4,1.0 C 7.4,4.4 5.0,6.2 2.2,6.2 L -4.6,6.2 A 6.2,6.2 0 0 1 -4.6,-6.2 Z"
                      />
                      <path
                        className="vmap-train-glow-inner"
                        d="M -4.4,-4.7 L 2.2,-4.7 C 4.5,-4.7 6.5,-3.3 10.0,-0.75 Q 10.9,0 10.0,0.75 C 6.5,3.3 4.5,4.7 2.2,4.7 L -4.4,4.7 A 4.7,4.7 0 0 1 -4.4,-4.7 Z"
                      />

                      {/* Aerodynamic pill with triangular pointed nose (~16.7 x 7, matching station tick scale) */}
                      <path
                        className="vmap-train-body"
                        d="M -4.2,-3.5 L 2.0,-3.5 C 3.9,-3.5 5.6,-2.35 8.6,-0.52 Q 9.4,0 8.6,0.52 C 5.6,2.35 3.9,3.5 2.0,3.5 L -4.2,3.5 A 3.5,3.5 0 0 1 -4.2,-3.5 Z"
                      />

                      {/* Subtle bright nose chevron highlight emphasizing direction */}
                      <path
                        className="vmap-train-nose"
                        d="M 3.2,-1.7 L 6.6,0 L 3.2,1.7 L 4.4,0 Z"
                      />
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

      {/* Fixed-height bottom slot lowered cleanly near the bottom nav dock, unclipped shadows */}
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
              <button
                type="button"
                className={`vmap-mini-btn ${showTrains ? 'is-live-on' : ''}`}
                onClick={toggleShowTrains}
                aria-label={showTrains ? 'Сховати поїзди' : 'Показати поїзди'}
                aria-pressed={showTrains}
              >
                <TrainFront size={15} />
              </button>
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
          <div className="vmap-idle-row">
            <div className="vmap-idle-hint">
              <span>Торкніться 2 станцій для маршруту</span>
              <span>Подвійний тап — про станцію</span>
            </div>
            <button
              type="button"
              className={`vmap-live-btn ${showTrains ? 'active' : ''}`}
              onClick={toggleShowTrains}
              aria-pressed={showTrains}
            >
              <span className="vmap-live-dot" aria-hidden="true" />
              <TrainFront size={14} />
              <span>Поїзди</span>
            </button>
          </div>
        )}
      </div>

      {/* Double-tap Station Info Sheet */}
      <StationInfoModal
        node={inspectedNode}
        preferredStationId={preferredStationId}
        data={data}
        onNavigateStation={handleNavigateStation}
        onClose={() => {
          setInspectedNode(null);
          setPreferredStationId(null);
        }}
      />
    </div>
  );
}
