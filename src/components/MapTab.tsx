import { useMemo, useState } from 'react';
import { ArrowRight, Flag, Play, X } from 'lucide-react';
import verticalSvgRaw from '../assets/map-vertical.svg?raw';
import type { DayType, MetroLine, ScheduleData, Station } from '../types';
import { hapticImpact, hapticSelect } from '../lib/telegram';

interface MapNode {
  id: string;
  stationIds: string[];
  x: number;
  y: number;
  /** Label hitbox direction so tapping the text label also selects the station */
  labelSide: 'left' | 'right' | 'bottom';
}

const LINE_COLORS: Record<number, string> = {
  1: '#D32C33',
  2: '#0D79AF',
  3: '#00914D',
};

// Exact coordinates matched 1-to-1 with viewBox="86 544 662 900" of Вчасно Вертикальная.svg
const MAP_NODES: MapNode[] = [
  // Line 1 (Red, x = 303)
  { id: 'kholodna-hora', stationIds: ['kholodna-hora'], x: 303, y: 640, labelSide: 'left' },
  { id: 'vokzalna', stationIds: ['vokzalna'], x: 303, y: 704, labelSide: 'left' },
  { id: 'tsentralnyi-rynok', stationIds: ['tsentralnyi-rynok'], x: 303, y: 768, labelSide: 'left' },
  {
    id: 'hub-maidan',
    stationIds: ['maidan-konstytutsii', 'istorychnyi-muzei'],
    x: 303,
    y: 832,
    labelSide: 'left',
  },
  { id: 'levada', stationIds: ['levada'], x: 303, y: 896, labelSide: 'left' },
  {
    id: 'hub-sportyvna',
    stationIds: ['sportyvna', 'metrobudivnykiv'],
    x: 303,
    y: 960,
    labelSide: 'left',
  },
  { id: 'zavodska', stationIds: ['zavodska'], x: 303, y: 1024, labelSide: 'left' },
  { id: 'turboatom', stationIds: ['turboatom'], x: 303, y: 1088, labelSide: 'left' },
  { id: 'palats-sportu', stationIds: ['palats-sportu'], x: 303, y: 1152, labelSide: 'left' },
  { id: 'armiiska', stationIds: ['armiiska'], x: 303, y: 1216, labelSide: 'left' },
  { id: 'maselskoho', stationIds: ['maselskoho'], x: 303, y: 1280, labelSide: 'left' },
  { id: 'traktornyi-zavod', stationIds: ['traktornyi-zavod'], x: 303, y: 1344, labelSide: 'left' },
  { id: 'industrialna', stationIds: ['industrialna'], x: 303, y: 1408, labelSide: 'left' },

  // Line 3 (Green, top right x = 525 + diagonal arc)
  { id: 'peremoha', stationIds: ['peremoha'], x: 525, y: 576, labelSide: 'right' },
  { id: 'oleksiivska', stationIds: ['oleksiivska'], x: 525, y: 640, labelSide: 'right' },
  { id: '23-serpnia', stationIds: ['23-serpnia'], x: 525, y: 704, labelSide: 'right' },
  { id: 'botanichnyi-sad', stationIds: ['botanichnyi-sad'], x: 525, y: 768, labelSide: 'right' },
  { id: 'naukova', stationIds: ['naukova'], x: 525, y: 832, labelSide: 'right' },
  {
    id: 'hub-derzhprom',
    stationIds: ['derzhprom', 'universytet'],
    x: 515,
    y: 896,
    labelSide: 'right',
  },
  {
    id: 'arkhitektora-beketova',
    stationIds: ['arkhitektora-beketova'],
    x: 456,
    y: 936,
    labelSide: 'bottom',
  },
  {
    id: 'zakhysnykiv-ukrainy',
    stationIds: ['zakhysnykiv-ukrainy'],
    x: 400,
    y: 968,
    labelSide: 'bottom',
  },

  // Line 2 (Blue, bottom right x = 525)
  { id: 'yaroslava-mudroho', stationIds: ['yaroslava-mudroho'], x: 525, y: 1024, labelSide: 'right' },
  { id: 'kyivska', stationIds: ['kyivska'], x: 525, y: 1088, labelSide: 'right' },
  {
    id: 'akademika-barabashova',
    stationIds: ['akademika-barabashova'],
    x: 525,
    y: 1152,
    labelSide: 'right',
  },
  { id: 'akademika-pavlova', stationIds: ['akademika-pavlova'], x: 525, y: 1216, labelSide: 'right' },
  { id: 'studentska', stationIds: ['studentska'], x: 525, y: 1280, labelSide: 'right' },
  { id: 'saltivska', stationIds: ['saltivska'], x: 525, y: 1344, labelSide: 'right' },
];

interface MapTabProps {
  data: ScheduleData | null;
  dayType: DayType;
  fromId: string | null;
  toId: string | null;
  onPickFrom: (stationId: string) => void;
  onPickTo: (stationId: string) => void;
}

export function MapTab({ data, dayType, fromId, toId, onPickFrom, onPickTo }: MapTabProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeStationId, setActiveStationId] = useState<string | null>(null);

  const { stationById, lineByStation } = useMemo(() => {
    const sMap = new Map<string, Station>();
    const lMap = new Map<string, MetroLine>();
    if (!data) return { stationById: sMap, lineByStation: lMap };
    for (const l of data.lines) {
      const colored = { ...l, color: LINE_COLORS[l.number] || l.color };
      for (const s of colored.stations) {
        sMap.set(s.id, s);
        lMap.set(s.id, colored);
      }
    }
    return { stationById: sMap, lineByStation: lMap };
  }, [data]);

  const selectedNode = useMemo(
    () => MAP_NODES.find((n) => n.id === selectedNodeId) ?? null,
    [selectedNodeId]
  );

  const resolvedStationId = useMemo(() => {
    if (!selectedNode) return null;
    if (activeStationId && selectedNode.stationIds.includes(activeStationId)) {
      return activeStationId;
    }
    return selectedNode.stationIds[0];
  }, [selectedNode, activeStationId]);

  const activeStation = resolvedStationId ? stationById.get(resolvedStationId) ?? null : null;
  const activeLine = resolvedStationId ? lineByStation.get(resolvedStationId) ?? null : null;

  // Compute next 3 upcoming departures in each direction for the tapped station
  const upcomingByDir = useMemo(() => {
    if (!data || !activeStation) return [];
    const dirs = data.schedules[dayType]?.[activeStation.id];
    if (!dirs) return [];

    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();

    return Object.entries(dirs).map(([targetId, list]) => {
      const targetName = stationById.get(targetId)?.name ?? targetId;
      const upcoming = list.filter((d) => d.t >= nowMin).slice(0, 3);
      const isNextMorning = upcoming.length === 0;
      const shown = isNextMorning ? list.slice(0, 3) : upcoming;
      return {
        targetId,
        targetName,
        times: shown.map((d) => `${d.time}${d.star ? '*' : ''}`),
        isNextMorning,
      };
    });
  }, [data, dayType, activeStation, stationById]);

  const handleTapNode = (node: MapNode) => {
    hapticSelect();
    setSelectedNodeId(node.id);
    // Prefer already-selected station if it belongs to this hub
    if (fromId && node.stationIds.includes(fromId)) {
      setActiveStationId(fromId);
    } else if (toId && node.stationIds.includes(toId)) {
      setActiveStationId(toId);
    } else {
      setActiveStationId(node.stationIds[0]);
    }
  };

  return (
    <div className="vmap-page">
      <div className="glass-card vmap-card">
        <div className="vmap-stage">
          {/* Author's vertical SVG map */}
          <div
            className="vmap-layer"
            dangerouslySetInnerHTML={{ __html: verticalSvgRaw }}
            aria-hidden="true"
          />

          {/* Interactive overlay aligned 1:1 with viewBox="86 544 662 900" */}
          <svg
            className="vmap-overlay"
            viewBox="86 544 662 900"
            role="img"
            aria-label="Інтерактивна схема харківського метрополітену"
          >
            {MAP_NODES.map((node) => {
              const isFrom = Boolean(fromId && node.stationIds.includes(fromId));
              const isTo = Boolean(toId && node.stationIds.includes(toId));
              const isSelected = selectedNodeId === node.id;

              const hitX =
                node.labelSide === 'left'
                  ? 105
                  : node.labelSide === 'right'
                    ? node.x - 26
                    : node.x - 32;
              const hitW =
                node.labelSide === 'left'
                  ? node.x - 105 + 28
                  : node.labelSide === 'right'
                    ? 740 - (node.x - 26)
                    : 64;

              return (
                <g
                  key={node.id}
                  className="vmap-hotspot"
                  onClick={() => handleTapNode(node)}
                  role="button"
                  tabIndex={0}
                >
                  {/* Selection / A-B route marker */}
                  {(isFrom || isTo || isSelected) && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isFrom || isTo ? 22 : 19}
                      className={`vmap-marker ${
                        isFrom ? 'is-from' : isTo ? 'is-to' : 'is-selected'
                      }`}
                    />
                  )}

                  {(isFrom || isTo) && (
                    <text
                      x={node.x}
                      y={node.y + 5.5}
                      textAnchor="middle"
                      className="vmap-marker-letter"
                    >
                      {isFrom && isTo ? 'А·Б' : isFrom ? 'А' : 'Б'}
                    </text>
                  )}

                  {/* Generous invisible tap target covering dot + station name */}
                  <rect
                    x={hitX}
                    y={node.y - 26}
                    width={hitW}
                    height={52}
                    rx={12}
                    fill="transparent"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="vmap-hint">
          Торкніться будь-якої станції для розкладу або вибору маршруту
        </div>
      </div>

      {/* Liquid Glass station action sheet */}
      {selectedNode && activeStation && activeLine && (
        <div className="modal-backdrop" onClick={() => setSelectedNodeId(null)}>
          <div className="modal-glass" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  className="line-badge"
                  style={{ backgroundColor: activeLine.color }}
                >
                  {activeLine.number}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {activeStation.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {activeLine.shortName} лінія
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Закрити"
              >
                <X size={17} />
              </button>
            </div>

            {/* Transfer hub switcher if node has 2 stations */}
            {selectedNode.stationIds.length > 1 && (
              <div className="pill-toggle-wrap">
                <div
                  className="pill-toggle"
                  style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
                >
                  <span
                    className="seg-lens"
                    style={{
                      width: '50%',
                      transform: `translate3d(${
                        selectedNode.stationIds.indexOf(activeStation.id) * 100
                      }%, 0, 0)`,
                    }}
                  />
                  {selectedNode.stationIds.map((stId) => {
                    const st = stationById.get(stId);
                    const ln = lineByStation.get(stId);
                    if (!st || !ln) return null;
                    return (
                      <button
                        key={stId}
                        type="button"
                        className={activeStation.id === stId ? 'active' : ''}
                        onClick={() => {
                          hapticSelect();
                          setActiveStationId(stId);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: ln.color,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {st.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Next departures */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {upcomingByDir.map((dir) => (
                <div key={dir.targetId} className="vmap-dep-row">
                  <div className="vmap-dep-dir">
                    <ArrowRight size={13} style={{ flexShrink: 0 }} />
                    <span>{dir.targetName}</span>
                  </div>
                  <div className="vmap-dep-times">
                    {dir.isNextMorning && (
                      <span className="vmap-dep-tag">завтра:</span>
                    )}
                    {dir.times.join(' · ')}
                  </div>
                </div>
              ))}
            </div>

            {/* Instant route actions */}
            <div className="vmap-actions">
              <button
                type="button"
                className="vmap-action-btn"
                onClick={() => {
                  hapticImpact('medium');
                  onPickFrom(activeStation.id);
                  setSelectedNodeId(null);
                }}
              >
                <Play size={14} />
                Звідси
              </button>

              <button
                type="button"
                className="vmap-action-btn primary"
                onClick={() => {
                  hapticImpact('medium');
                  onPickTo(activeStation.id);
                  setSelectedNodeId(null);
                }}
              >
                <Flag size={14} />
                Сюди
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
