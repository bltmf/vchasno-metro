import { useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw, X } from 'lucide-react';
import verticalSvgRaw from '../assets/map-vertical.svg?raw';
import type { DayType, ScheduleData } from '../types';
import {
  MAP_NODES,
  NODE_BY_STATION,
  buildLegGeometry,
  findBestMapRoute,
  type MapNode,
} from '../lib/mapGeometry';
import { hapticImpact, hapticSelect } from '../lib/telegram';

interface MapTabProps {
  data: ScheduleData | null;
  dayType: DayType;
}

export function MapTab({ data, dayType }: MapTabProps) {
  // Completely independent route state for the interactive scheme tab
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

  // Build exact directed SVG leg paths, animation timings, and visited station IDs
  const routeVisual = useMemo(() => {
    if (!trip) return null;

    const legs: Array<{
      d: string;
      color: string;
      delayMs: number;
      durationMs: number;
    }> = [];
    const visitedIds = new Set<string>();
    const activeHubNodeIds = new Set<string>();

    let cursorMs = 40;
    for (const leg of trip.legs) {
      const { d, visitedStationIds } = buildLegGeometry(leg);
      for (const sid of visitedStationIds) {
        visitedIds.add(sid);
        const node = NODE_BY_STATION[sid];
        if (node?.hubGradId) activeHubNodeIds.add(node.id);
      }
      // Duration proportional to stops count for natural steady travel speed
      const durationMs = Math.max(320, Math.min(680, 180 + leg.stopsCount * 75));
      legs.push({
        d,
        color: leg.line.color,
        delayMs: cursorMs,
        durationMs,
      });
      cursorMs += durationMs + 70;
    }

    // Also include both sides of any visited transfer hub so its dual label stays vivid
    for (const hubId of activeHubNodeIds) {
      const hubNode = MAP_NODES.find((n) => n.id === hubId);
      if (hubNode) {
        for (const sid of hubNode.stationIds) visitedIds.add(sid);
      }
    }

    return {
      legs,
      visitedIds: Array.from(visitedIds),
      activeHubs: MAP_NODES.filter((n) => activeHubNodeIds.has(n.id)),
      totalAnimMs: cursorMs,
    };
  }, [trip]);

  // Dynamic CSS selectors to keep ONLY on-route station labels/ticks/hubs vivid while everything else turns gray
  const routeHighlightCss = useMemo(() => {
    if (!routeVisual) return '';
    const stSelectors = routeVisual.visitedIds
      .map((id) => `.vmap-stage.has-route .vmap-svg [data-st~="${id}"]`)
      .join(',\n');
    const tickRectSelectors = routeVisual.visitedIds
      .map((id) => `.vmap-stage.has-route .vmap-svg .vmap-tick[data-st~="${id}"] rect`)
      .join(',\n');
    const hubCoreSelectors = routeVisual.visitedIds
      .map((id) => `.vmap-stage.has-route .vmap-svg .vmap-hub[data-st~="${id}"] .vmap-hub-core`)
      .join(',\n');
    const hubOuterSelectors = routeVisual.visitedIds
      .map((id) => `.vmap-stage.has-route .vmap-svg .vmap-hub[data-st~="${id}"] .vmap-hub-outer`)
      .join(',\n');

    return `
      ${stSelectors} {
        opacity: 1 !important;
      }
      ${tickRectSelectors} {
        filter: none !important;
      }
      ${hubCoreSelectors} {
        filter: none !important;
      }
      ${hubOuterSelectors} {
        opacity: 1 !important;
      }
    `;
  }, [routeVisual]);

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

    // If a full route is already shown, tapping a new station starts a fresh route from it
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
      {routeHighlightCss && <style>{routeHighlightCss}</style>}

      {/* Full-size borderless vertical SVG directly on the canvas */}
      <div className={`vmap-stage ${routeVisual ? 'has-route' : ''}`}>
        {/* Base vertical vector map */}
        <div
          className="vmap-layer"
          dangerouslySetInnerHTML={{ __html: verticalSvgRaw }}
          aria-hidden="true"
        />

        {/* Animated route overlay + interactive station hit targets */}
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

          {/* Animated vivid colored route segments */}
          {routeVisual && (
            <g key={routeAnimKey}>
              {routeVisual.legs.map((leg, idx) => (
                <path
                  key={`leg-${idx}`}
                  d={leg.d}
                  fill="none"
                  stroke={leg.color}
                  strokeWidth={9}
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

              {/* Re-draw active transfer hub circles cleanly ON TOP of animated colored route strokes */}
              {routeVisual.activeHubs.map((hub) => {
                const gradMap: Record<string, string> = {
                  'vmap-hub-red-blue': 'ov-hub-red-blue',
                  'vmap-hub-red-green': 'ov-hub-red-green',
                  'vmap-hub-green-blue': 'ov-hub-green-blue',
                };
                const grad = gradMap[hub.hubGradId ?? ''] ?? 'ov-hub-red-blue';
                return (
                  <g key={`active-hub-${hub.id}`} className="vmap-hub-pop">
                    <circle className="vmap-hub-outer" cx={hub.x} cy={hub.y} r="13.2" />
                    <circle className="vmap-hub-gap" cx={hub.x} cy={hub.y} r="9.6" />
                    <circle cx={hub.x} cy={hub.y} r="6.7" fill={`url(#${grad})`} />
                  </g>
                );
              })}
            </g>
          )}

          {/* Start & End station indicator rings */}
          {startNode && (
            <g className="vmap-endpoint-pop" key={`start-${startNode.id}`}>
              <circle
                cx={startNode.x}
                cy={startNode.y}
                r={startNode.hubGradId ? 17.5 : 13.5}
                className="vmap-endpoint-ring start"
              />
            </g>
          )}

          {endNode && (
            <g className="vmap-endpoint-pop" key={`end-${endNode.id}-${routeAnimKey}`}>
              <circle
                cx={endNode.x}
                cy={endNode.y}
                r={endNode.hubGradId ? 17.5 : 13.5}
                className="vmap-endpoint-ring end"
              />
            </g>
          )}

          {/* Invisible generous touch targets over all 27 nodes & labels */}
          {MAP_NODES.map((node) => {
            const hitX =
              node.labelSide === 'left'
                ? 100
                : node.labelSide === 'right'
                  ? node.x - 24
                  : node.x - 32;
            const hitW =
              node.labelSide === 'left'
                ? node.x - 100 + 26
                : node.labelSide === 'right'
                  ? 740 - (node.x - 24)
                  : 64;

            return (
              <rect
                key={`hit-${node.id}`}
                x={hitX}
                y={node.y - 26}
                width={hitW}
                height={52}
                rx={12}
                fill="transparent"
                className="vmap-hotspot"
                onClick={() => handleTapNode(node)}
              />
            );
          })}
        </svg>
      </div>

      {/* Compact Liquid Glass route bar when user interacts with the map */}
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
  );
}
