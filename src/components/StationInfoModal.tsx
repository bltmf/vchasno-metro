import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Landmark,
  PawPrint,
  ShoppingBag,
  Sparkles,
  TrainFront,
  TramFront,
  Trees,
  X,
} from 'lucide-react';
import type { DayType, DepartureEntry, MetroLine, ScheduleData, Station } from '../types';
import type { MapNode } from '../lib/mapGeometry';
import { kyivNow } from '../lib/kyivTime';
import { STATION_INFO, type LandmarkLucideIcon } from '../lib/stationInfo';
import { MAP_DECOR_ICONS } from '../lib/mapDecorations';
import { STATION_PICTOGRAMS } from '../lib/stationPictograms';
import { hapticSelect } from '../lib/telegram';

interface StationInfoModalProps {
  node: MapNode | null;
  preferredStationId: string | null;
  data: ScheduleData | null;
  onNavigateStation: (stationId: string) => void;
  onClose: () => void;
}

function getCurrentMinutes(): number {
  const n = kyivNow();
  return n.getHours() * 60 + n.getMinutes();
}

function getTodayDayType(): DayType {
  const dow = kyivNow().getDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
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

function renderLucideLandmark(kind: LandmarkLucideIcon) {
  switch (kind) {
    case 'university':
      return <GraduationCap size={20} />;
    case 'zoo':
      return <PawPrint size={20} />;
    case 'park':
      return <Trees size={20} />;
    case 'tree':
      return <Sparkles size={20} />;
    case 'market':
      return <ShoppingBag size={20} />;
  }
}

const STATION_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? 36 : -36,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? -36 : 36,
    opacity: 0,
  }),
};

export function StationInfoModal({
  node,
  preferredStationId,
  data,
  onNavigateStation,
  onClose,
}: StationInfoModalProps) {
  const [activeStationId, setActiveStationId] = useState<string>('');
  const [slideDir, setSlideDir] = useState<number>(0);
  const [nowMin, setNowMin] = useState<number>(getCurrentMinutes);
  const [fullScheduleOpen, setFullScheduleOpen] = useState<boolean>(false);
  const [scheduleDirIdx, setScheduleDirIdx] = useState<number>(0);
  const [imgLoaded, setImgLoaded] = useState<boolean>(false);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const todayDayType = getTodayDayType();

  // Sync activeStationId when node or preferredStationId changes
  useEffect(() => {
    if (!node) return;
    const target =
      preferredStationId && node.stationIds.includes(preferredStationId)
        ? preferredStationId
        : node.stationIds[0] ?? '';
    setActiveStationId(target);
    setNowMin(getCurrentMinutes());
    setFullScheduleOpen(false);
    setScheduleDirIdx(0);
    setImgLoaded(false);
    setImgFailed(false);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [node, preferredStationId]);

  // Reset image & direction index when switching stations inside a transfer hub
  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(false);
    setScheduleDirIdx(0);
    setFullScheduleOpen(false);
  }, [activeStationId]);

  // Live clock refresh every 30s while open
  useEffect(() => {
    if (!node) return;
    const id = window.setInterval(() => setNowMin(getCurrentMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, [node]);

  // Lock body scroll & support Escape / Arrow keys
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
  const pictogram = activeStationId ? STATION_PICTOGRAMS[activeStationId] ?? null : null;

  // Adjacent stations along the SAME line:
  // Red: ХГ (0) -> Індустріальна (12) [right = +1]
  // Green: Перемога (0) -> Метробудівників (8) [right = +1]
  // Blue: Історичний музей (0) <- ... <- Салтівська (7) [left from Салтівська = -1]
  const prevStation = useMemo(() => {
    if (!currentInfo) return null;
    const { line, station } = currentInfo;
    return line.stations[station.order - 1] ?? null;
  }, [currentInfo]);

  const nextStation = useMemo(() => {
    if (!currentInfo) return null;
    const { line, station } = currentInfo;
    return line.stations[station.order + 1] ?? null;
  }, [currentInfo]);

  const goToNeighbor = (dir: -1 | 1) => {
    const target = dir === 1 ? nextStation : prevStation;
    if (!target) return;
    hapticSelect();
    setSlideDir(dir);
    onNavigateStation(target.id);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchRef.current.x;
    const dy = e.changedTouches[0].clientY - touchRef.current.y;
    touchRef.current = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (dx < 0) goToNeighbor(1);
    else goToNeighbor(-1);
  };

  const directions = useMemo(() => {
    if (!data || !activeStationId) return [];
    const byDir = data.schedules[todayDayType]?.[activeStationId] ?? {};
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
  }, [data, activeStationId, todayDayType, nowMin, stationLookup]);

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
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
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

              {/* Subtle line-neighbor navigation arrows on hero top-left */}
              <div className="st-hero-nav">
                <button
                  type="button"
                  className="st-nav-arrow"
                  disabled={!prevStation}
                  onClick={() => goToNeighbor(-1)}
                  aria-label={
                    prevStation ? `Попередня станція: ${prevStation.name}` : 'Початок лінії'
                  }
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  className="st-nav-arrow"
                  disabled={!nextStation}
                  onClick={() => goToNeighbor(1)}
                  aria-label={
                    nextStation ? `Наступна станція: ${nextStation.name}` : 'Кінець лінії'
                  }
                >
                  <ChevronRight size={17} />
                </button>
              </div>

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
                  <span className="st-line-name">{currentInfo.line.name}</span>
                </div>
                <div className="st-hero-name-row">
                  <h2 className="st-hero-name">{currentInfo.station.name}</h2>
                  {pictogram && (
                    <svg
                      viewBox={pictogram.viewBox}
                      className="st-hero-pictogram"
                      aria-hidden="true"
                      dangerouslySetInnerHTML={{ __html: pictogram.innerHtml }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Scrollable Body with smooth horizontal swipe transition */}
            <div className="st-modal-body" ref={bodyRef}>
              <AnimatePresence mode="wait" custom={slideDir} initial={false}>
                <motion.div
                  key={activeStationId}
                  custom={slideDir}
                  variants={STATION_SLIDE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="st-body-stack"
                >
                  {/* Transfer Hub Station Switcher */}
                  {node.stationIds.length > 1 && (
                    <div className="st-seg-shell">
                      <div className="st-seg-track">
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
                                setSlideDir(0);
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
                    </div>
                  )}

                  {/* 1. Nearest Trains (automatically matches today's weekday/weekend) */}
                  <section className="st-section">
                    <div className="st-sec-head">
                      <div className="st-sec-title">
                        <Clock size={15} />
                        <span>Найближчі поїзди</span>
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

                  {/* 2. Surface Transport (Trams & Trolleybuses) */}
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

                  {/* 3. Bus Terminals & Rail Stations (unified card, bare icons without pill boxes) */}
                  {meta?.terminals && meta.terminals.length > 0 && (
                    <section className="st-section">
                      <div className="st-sec-head">
                        <div className="st-sec-title">
                          <TrainFront size={15} />
                          <span>Автостанції та вокзали</span>
                        </div>
                      </div>

                      <div className="st-group-card">
                        {meta.terminals.map((term) => (
                          <div key={term.name} className="st-bare-row">
                            <div className="st-bare-icon">
                              {term.type === 'bus' && busIcon ? (
                                <svg
                                  viewBox={busIcon.viewBox}
                                  width="20"
                                  height="20"
                                  className="st-svg-icon"
                                  aria-hidden="true"
                                >
                                  {busIcon.paths.map((d, i) => (
                                    <path key={i} d={d} />
                                  ))}
                                </svg>
                              ) : (
                                <TrainFront size={20} />
                              )}
                            </div>
                            <span className="st-info-label">{term.name}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 4. Landmarks (unified card, bare silhouettes/icons without pill boxes) */}
                  {meta?.landmarks && meta.landmarks.length > 0 && (
                    <section className="st-section">
                      <div className="st-sec-head">
                        <div className="st-sec-title">
                          <Landmark size={15} />
                          <span>
                            {meta.landmarks.length > 1
                              ? 'Визначні місця поруч'
                              : 'Визначне місце поруч'}
                          </span>
                        </div>
                      </div>

                      <div className="st-group-card">
                        {meta.landmarks.map((lm) => {
                          const decor = lm.iconKey ? MAP_DECOR_ICONS[lm.iconKey] : null;
                          const pic = lm.pictogramId ? STATION_PICTOGRAMS[lm.pictogramId] : null;
                          return (
                            <div key={lm.name} className="st-bare-row">
                              <div className="st-bare-landmark-icon">
                                {decor ? (
                                  <svg
                                    viewBox={decor.viewBox}
                                    className="st-landmark-svg"
                                    preserveAspectRatio="xMidYMid meet"
                                    aria-hidden="true"
                                  >
                                    {decor.paths.map((d, i) => (
                                      <path key={i} d={d} />
                                    ))}
                                  </svg>
                                ) : pic ? (
                                  <svg
                                    viewBox={pic.viewBox}
                                    className="st-landmark-pic-svg"
                                    preserveAspectRatio="xMidYMid meet"
                                    aria-hidden="true"
                                    dangerouslySetInnerHTML={{ __html: pic.innerHtml }}
                                  />
                                ) : lm.lucideIcon ? (
                                  renderLucideLandmark(lm.lucideIcon)
                                ) : (
                                  <Landmark size={20} />
                                )}
                              </div>
                              <span className="st-info-label">{lm.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* 5. Full Station Timetable (ONE unified expanding Liquid Glass card) */}
                  {directions.length > 0 && (
                    <section className="st-section">
                      <div className="st-full-sched-card">
                        <button
                          type="button"
                          className="st-full-sched-toggle"
                          onClick={() => {
                            hapticSelect();
                            setFullScheduleOpen((v) => !v);
                          }}
                        >
                          <span>
                            Повний графік ({todayDayType === 'weekday' ? 'будні' : 'вихідні'})
                          </span>
                          <ChevronDown
                            size={17}
                            className={`st-chev ${fullScheduleOpen ? 'open' : ''}`}
                          />
                        </button>

                        <div className={`collapse-grid ${fullScheduleOpen ? 'open' : ''}`}>
                          <div className="collapse-grid-inner">
                            <div className="st-full-sched-inner">
                              {directions.length > 1 && (
                                <div className="st-seg-shell compact">
                                  <div className="st-seg-track">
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
                                        className={`st-dir-btn ${
                                          scheduleDirIdx === idx ? 'active' : ''
                                        }`}
                                        onClick={() => {
                                          hapticSelect();
                                          setScheduleDirIdx(idx);
                                        }}
                                      >
                                        → {d.terminalName}
                                      </button>
                                    ))}
                                  </div>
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
                      </div>
                    </section>
                  )}

                  {/* Copyright attribution */}
                  <p className="st-copyright">
                    Фотографії станцій та графіки руху взято з офіційного сайту КП «Харківський
                    метрополітен» (metro.kharkiv.ua). Усі авторські права належать правовласнику.
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
