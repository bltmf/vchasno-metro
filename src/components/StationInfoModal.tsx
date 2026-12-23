import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  Clock,
  Landmark,
  TrainFront,
  TramFront,
  X,
} from 'lucide-react';
import type { DayType, DepartureEntry, MetroLine, ScheduleData, Station } from '../types';
import type { MapNode } from '../lib/mapGeometry';
import { STATION_INFO } from '../lib/stationInfo';
import { MAP_DECOR_ICONS } from '../lib/mapDecorations';
import { hapticSelect } from '../lib/telegram';

interface StationInfoModalProps {
  node: MapNode | null;
  data: ScheduleData | null;
  defaultDayType: DayType;
  onClose: () => void;
}

function getCurrentMinutes(): number {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

function formatCountdown(diffMin: number): string {
  if (diffMin <= 0) return 'зараз';
  if (diffMin < 60) return `через ${diffMin} хв`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `через ${h} год ${m} хв` : `через ${h} год`;
}

function groupByHour(entries: DepartureEntry[]): Array<{ hour: string; items: DepartureEntry[] }> {
  const map = new Map<string, DepartureEntry[]>();
  for (const e of entries) {
    const hour = e.time.slice(0, 2);
    const arr = map.get(hour);
    if (arr) arr.push(e);
    else map.set(hour, [e]);
  }
  return Array.from(map.entries()).map(([hour, items]) => ({ hour, items }));
}

export function StationInfoModal({
  node,
  data,
  defaultDayType,
  onClose,
}: StationInfoModalProps) {
  const [activeStationId, setActiveStationId] = useState<string>('');
  const [viewDayType, setViewDayType] = useState<DayType>(defaultDayType);
  const [nowMin, setNowMin] = useState<number>(getCurrentMinutes);
  const [fullScheduleOpen, setFullScheduleOpen] = useState<boolean>(false);
  const [scheduleDirIdx, setScheduleDirIdx] = useState<number>(0);
  const [imgLoaded, setImgLoaded] = useState<boolean>(false);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  // Sync when a new station node is opened
  useEffect(() => {
    if (!node) return;
    setActiveStationId(node.stationIds[0] ?? '');
    setViewDayType(defaultDayType);
    setNowMin(getCurrentMinutes());
    setFullScheduleOpen(false);
    setScheduleDirIdx(0);
    setImgLoaded(false);
    setImgFailed(false);
  }, [node, defaultDayType]);

  // Reset image loading state when switching stations inside a transfer hub
  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setScheduleDirIdx(0);
  }, [activeStationId]);

  // Live clock refresh every 30s while open
  useEffect(() => {
    if (!node) return;
    const id = window.setInterval(() => setNowMin(getCurrentMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, [node]);

  // Lock body scroll & support Escape key
  useEffect(() => {
    if (!node) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [node, onClose]);

  const stationLookup = useMemo(() => {
    const stations = new Map<string, { station: Station; line: MetroLine }>();
    if (!data) return stations;
    for (const line of data.lines) {
      for (const st of line.stations) {
        stations.set(st.id, { station: st, line });
      }
    }
    return stations;
  }, [data]);

  const currentInfo = activeStationId ? stationLookup.get(activeStationId) ?? null : null;
  const meta = activeStationId ? STATION_INFO[activeStationId] ?? null : null;

  const directions = useMemo(() => {
    if (!data || !activeStationId) return [];
    const byDir = data.schedules[viewDayType]?.[activeStationId] ?? {};
    return Object.entries(byDir).map(([terminalId, entries]) => {
      const terminalName = stationLookup.get(terminalId)?.station.name ?? terminalId;
      const upcoming = entries.filter((e) => e.t >= nowMin);
      const nextFour = upcoming.slice(0, 4);
      const firstEntry = entries[0] ?? null;
      return {
        terminalId,
        terminalName,
        entries,
        nextFour,
        nextMinute: nextFour[0]?.t ?? null,
        firstEntry,
      };
    });
  }, [data, activeStationId, viewDayType, nowMin, stationLookup]);

  const activeDir = directions[Math.min(scheduleDirIdx, Math.max(0, directions.length - 1))] ?? null;
  const hourlyRows = useMemo(
    () => (activeDir ? groupByHour(activeDir.entries) : []),
    [activeDir]
  );

  const hasStarInUpcoming = directions.some((d) => d.nextFour.some((e) => e.star));
  const hasStarInFull = Boolean(activeDir?.entries.some((e) => e.star));

  const busIcon = MAP_DECOR_ICONS.busTerminal;

  return createPortal(
    <AnimatePresence>
      {node && currentInfo && (
        <motion.div
          key="station-modal-backdrop"
          className="st-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.24, delay: 0.08, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } }}
          onClick={onClose}
        >
          <motion.div
            key="station-modal-sheet"
            className="st-modal-sheet"
            initial={{ opacity: 0, scale: 0.86, y: 18 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              scale: 0.9,
              y: 12,
              transition: { duration: 0.18, ease: 'easeIn' },
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Інформація про станцію ${currentInfo.station.name}`}
          >
            {/* Hero Station Photo */}
            <div className="st-hero">
              {meta?.photoUrl && !imgFailed ? (
                <img
                  key={meta.photoUrl}
                  src={meta.photoUrl}
                  alt={`Станція метро ${currentInfo.station.name}`}
                  className={`st-hero-img ${imgLoaded ? 'loaded' : ''}`}
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <div
                  className="st-hero-fallback"
                  style={{
                    background: `linear-gradient(135deg, ${currentInfo.line.color}44, var(--glass-bg-inner))`,
                  }}
                />
              )}
              <div className="st-hero-scrim" />

              <button
                type="button"
                className="st-close-btn"
                onClick={() => {
                  hapticSelect();
                  onClose();
                }}
                aria-label="Закрити"
              >
                <X size={18} />
              </button>

              <div className="st-hero-title-wrap">
                <div className="st-line-pill">
                  <span
                    className="st-line-num"
                    style={{ background: currentInfo.line.color }}
                  >
                    {currentInfo.line.number}
                  </span>
                  <span className="st-line-name">{currentInfo.line.name}</span>
                </div>
                <h2 className="st-hero-name">{currentInfo.station.name}</h2>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="st-modal-body">
              {/* Transfer Hub Station Switcher */}
              {node.stationIds.length > 1 && (
                <div className="st-hub-switch seg-track">
                  <span
                    className="seg-lens"
                    style={{
                      width: `${100 / node.stationIds.length}%`,
                      transform: `translate3d(${
                        Math.max(0, node.stationIds.indexOf(activeStationId)) * 100
                      }%, 0, 0)`,
                    }}
                  />
                  {node.stationIds.map((sid) => {
                    const stEntry = stationLookup.get(sid);
                    if (!stEntry) return null;
                    const active = sid === activeStationId;
                    return (
                      <button
                        key={sid}
                        type="button"
                        className={`st-hub-tab ${active ? 'active' : ''}`}
                        onClick={() => {
                          if (active) return;
                          hapticSelect();
                          setActiveStationId(sid);
                        }}
                      >
                        <span
                          className="st-dot"
                          style={{ background: stEntry.line.color }}
                        />
                        <span className="st-hub-tab-label">{stEntry.station.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 1. Nearest Trains */}
              <section className="st-section">
                <div className="st-sec-head">
                  <div className="st-sec-title">
                    <Clock size={15} />
                    <span>Найближчі поїзди</span>
                  </div>
                  <div className="st-day-switch seg-track">
                    <span
                      className="seg-lens"
                      style={{
                        width: '50%',
                        transform: `translate3d(${viewDayType === 'weekday' ? 0 : 100}%, 0, 0)`,
                      }}
                    />
                    <button
                      type="button"
                      className={`st-day-btn ${viewDayType === 'weekday' ? 'active' : ''}`}
                      onClick={() => {
                        hapticSelect();
                        setViewDayType('weekday');
                      }}
                    >
                      Будні
                    </button>
                    <button
                      type="button"
                      className={`st-day-btn ${viewDayType === 'weekend' ? 'active' : ''}`}
                      onClick={() => {
                        hapticSelect();
                        setViewDayType('weekend');
                      }}
                    >
                      Вихідні
                    </button>
                  </div>
                </div>

                <div className="st-trains-list">
                  {directions.map((dir) => {
                    const next = dir.nextFour[0] ?? null;
                    const rest = dir.nextFour.slice(1);
                    return (
                      <div key={dir.terminalId} className="st-train-card">
                        <div className="st-train-dir">
                          <span
                            className="st-dot"
                            style={{ background: currentInfo.line.color }}
                          />
                          <span>У напрямку «{dir.terminalName}»</span>
                        </div>

                        {next ? (
                          <div className="st-train-times-row">
                            <div className="st-train-primary">
                              <span className="st-train-big-time">
                                {next.time}
                                {next.star ? '*' : ''}
                              </span>
                              <span
                                className="st-train-eta"
                                style={{
                                  color: currentInfo.line.color,
                                }}
                              >
                                {formatCountdown(next.t - nowMin)}
                              </span>
                            </div>

                            {rest.length > 0 && (
                              <div className="st-train-next-pills">
                                {rest.map((e) => (
                                  <span key={e.time} className="st-time-chip">
                                    {e.time}
                                    {e.star ? '*' : ''}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="st-train-ended">
                            Рух на сьогодні завершено
                            {dir.firstEntry ? ` · перший рейс о ${dir.firstEntry.time}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {hasStarInUpcoming && (
                  <div className="st-star-note">
                    * Вхід у вестибюлі метро зачиняється о 22:00
                  </div>
                )}
              </section>

              {/* 2. Surface Transport (Trams & Trolleybuses from Вестибюль.svg) */}
              {meta && (meta.trams.length > 0 || meta.trolleybuses.length > 0) && (
                <section className="st-section">
                  <div className="st-sec-head">
                    <div className="st-sec-title">
                      <TramFront size={15} />
                      <span>Наземний транспорт поруч</span>
                    </div>
                  </div>

                  <div className="st-transport-box">
                    {meta.trams.length > 0 && (
                      <div className="st-transport-row">
                        <span className="st-transport-kind tram">Трамвай</span>
                        <div className="st-route-chips">
                          {meta.trams.map((num) => (
                            <span key={`tr-${num}`} className="st-route-chip tram">
                              {num}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {meta.trolleybuses.length > 0 && (
                      <div className="st-transport-row">
                        <span className="st-transport-kind trolley">Тролейбус</span>
                        <div className="st-route-chips">
                          {meta.trolleybuses.map((num) => (
                            <span key={`tb-${num}`} className="st-route-chip trolley">
                              {num}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* 3. Bus Terminals & Suburban Rail (if present) */}
              {meta?.terminals && meta.terminals.length > 0 && (
                <section className="st-section">
                  <div className="st-sec-head">
                    <div className="st-sec-title">
                      <TrainFront size={15} />
                      <span>Автостанції та вокзали</span>
                    </div>
                  </div>

                  <div className="st-info-list">
                    {meta.terminals.map((term) => (
                      <div key={term.name} className="st-info-tile">
                        <div className="st-info-icon">
                          {term.type === 'bus' && busIcon ? (
                            <svg
                              viewBox={busIcon.viewBox}
                              width="18"
                              height="18"
                              className="st-svg-icon"
                              aria-hidden="true"
                            >
                              {busIcon.paths.map((d, i) => (
                                <path key={i} d={d} />
                              ))}
                            </svg>
                          ) : (
                            <TrainFront size={17} />
                          )}
                        </div>
                        <span className="st-info-label">{term.name}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 4. Landmarks (if present, with authentic silhouette from Вестибюль.svg) */}
              {meta?.landmarks && meta.landmarks.length > 0 && (
                <section className="st-section">
                  <div className="st-sec-head">
                    <div className="st-sec-title">
                      <Landmark size={15} />
                      <span>Визначне місце поруч</span>
                    </div>
                  </div>

                  <div className="st-info-list">
                    {meta.landmarks.map((lm) => {
                      const icon = lm.iconKey ? MAP_DECOR_ICONS[lm.iconKey] : null;
                      return (
                        <div key={lm.name} className="st-landmark-tile">
                          {icon && (
                            <div className="st-landmark-art">
                              <svg
                                viewBox={icon.viewBox}
                                className="st-landmark-svg"
                                preserveAspectRatio="xMidYMid meet"
                                aria-hidden="true"
                              >
                                {icon.paths.map((d, i) => (
                                  <path key={i} d={d} />
                                ))}
                              </svg>
                            </div>
                          )}
                          <span className="st-info-label">{lm.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 5. Full Station Timetable */}
              {directions.length > 0 && (
                <section className="st-section">
                  <button
                    type="button"
                    className="st-full-sched-toggle"
                    onClick={() => {
                      hapticSelect();
                      setFullScheduleOpen((v) => !v);
                    }}
                  >
                    <span>
                      Повний графік ({viewDayType === 'weekday' ? 'будні' : 'вихідні'})
                    </span>
                    <ChevronDown
                      size={17}
                      className={`st-chev ${fullScheduleOpen ? 'open' : ''}`}
                    />
                  </button>

                  <div className={`collapse-grid ${fullScheduleOpen ? 'open' : ''}`}>
                    <div className="collapse-grid-inner">
                      <div className="st-full-sched-body">
                        {directions.length > 1 && (
                          <div className="st-dir-switch seg-track">
                            <span
                              className="seg-lens"
                              style={{
                                width: `${100 / directions.length}%`,
                                transform: `translate3d(${scheduleDirIdx * 100}%, 0, 0)`,
                              }}
                            />
                            {directions.map((d, idx) => (
                              <button
                                key={d.terminalId}
                                type="button"
                                className={`st-dir-btn ${scheduleDirIdx === idx ? 'active' : ''}`}
                                onClick={() => {
                                  hapticSelect();
                                  setScheduleDirIdx(idx);
                                }}
                              >
                                → {d.terminalName}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="st-hour-table">
                          {hourlyRows.map(({ hour, items }) => (
                            <div key={hour} className="st-hour-row">
                              <span className="st-hour-col">{hour}</span>
                              <div className="st-min-col">
                                {items.map((e) => {
                                  const isNext = activeDir?.nextMinute === e.t;
                                  const isPast = e.t < nowMin;
                                  return (
                                    <span
                                      key={e.time}
                                      className={`st-min-val ${isNext ? 'is-next' : ''} ${
                                        isPast ? 'is-past' : ''
                                      }`}
                                      style={
                                        isNext
                                          ? {
                                              background: currentInfo.line.color,
                                              color: '#ffffff',
                                            }
                                          : undefined
                                      }
                                    >
                                      {e.time.slice(3)}
                                      {e.star ? '*' : ''}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        {hasStarInFull && (
                          <div className="st-star-note">
                            * Рейси після 22:00 — вхід у вестибюль зачиняється о 22:00
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Copyright attribution */}
              <p className="st-copyright">
                Фотографії станцій та графіки руху взято з офіційного сайту КП «Харківський
                метрополітен» (metro.kharkiv.ua). Усі авторські права належать правовласнику.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
