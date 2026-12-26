import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { ArrowUpDown, Bell, BellRing, RotateCcw, Share2, Sparkles } from 'lucide-react';
import type { DayType, ScheduleData, Station, TimeMode } from '../types';
import {
  fetchServerReminderIds,
  loadReminders,
  saveReminders,
  type ActiveReminder,
} from '../lib/reminders';
import { calculateTrips, findHubWalk, formatMin, getEdgeWalks } from '../lib/router';
import { getTg, hapticImpact, hapticSelect } from '../lib/telegram';
import { DateSelector, TimeModeCard } from './DateTimeBlock';
import { StationComboField } from './StationComboField';
import { ReminderModal } from './ReminderModal';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const SWIPE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? 48 : -48,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? -48 : 48,
    opacity: 0,
  }),
};

interface PlanTabProps {
  data: ScheduleData;
  selectedDate: Date;
  onChangeDate: (date: Date) => void;
  dayType: DayType;
  fromId: string | null;
  toId: string | null;
  onChangeFrom: (id: string | null) => void;
  onChangeTo: (id: string | null) => void;
  timeMode: TimeMode;
  targetTime: string;
  onChangeTimeModeAndValue: (mode: TimeMode, time: string) => void;
  onResetPlan: () => void;
  onKeyboardOpenChange?: (open: boolean) => void;
}

export function PlanTab({
  data,
  selectedDate,
  onChangeDate,
  dayType,
  fromId,
  toId,
  onChangeFrom,
  onChangeTo,
  timeMode,
  targetTime,
  onChangeTimeModeAndValue,
  onResetPlan,
  onKeyboardOpenChange,
}: PlanTabProps) {
  const [openField, setOpenField] = useState<'from' | 'to' | null>(null);
  const [selectedOffset, setSelectedOffset] = useState<number | null>(null);
  const [swipeDir, setSwipeDir] = useState<number>(0);
  const [swipeEpoch, setSwipeEpoch] = useState<number>(0);
  const [swapCount, setSwapCount] = useState<number>(0);
  const [reminderOpen, setReminderOpen] = useState<boolean>(false);
  const [reminders, setReminders] = useState<ActiveReminder[]>(loadReminders);

  useEffect(() => saveReminders(reminders), [reminders]);

  // Sync with worker on mount so reminders cancelled in Telegram chat disappear in the Mini App
  useEffect(() => {
    let active = true;
    fetchServerReminderIds().then((liveIds) => {
      if (!active || !liveIds) return;
      setReminders((prev) => {
        const filtered = prev.filter((r) => liveIds.has(r.id));
        return filtered.length === prev.length ? prev : filtered;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const stationMap = useMemo(() => {
    const m = new Map<string, Station>();
    for (const l of data.lines) {
      for (const s of l.stations) m.set(s.id, s);
    }
    return m;
  }, [data]);

  const calc = useMemo(() => {
    if (!fromId || !toId || fromId === toId) return null;
    return calculateTrips(data, dayType, fromId, toId, timeMode, targetTime, 0);
  }, [data, dayType, fromId, toId, timeMode, targetTime]);

  const activeIdx =
    calc && selectedOffset !== null && calc.alternatives[selectedOffset]
      ? selectedOffset
      : calc?.recommendedIndex ?? 0;

  const activeTrip = calc?.alternatives[activeIdx] ?? null;
  const edgeWalks = activeTrip ? getEdgeWalks(activeTrip) : null;
  const hubWalk = fromId && toId ? findHubWalk(data, fromId, toId) : null;

  const tripKey = activeTrip
    ? [selectedDate.toDateString(), fromId, toId, activeTrip.boardFirstTrainMin].join('|')
    : '';
  const activeReminder =
    reminders.find((r) => r.tripKey === tripKey && r.mainAtMs > Date.now()) ?? null;

  const selectAlternative = (nextIdx: number) => {
    if (!calc || nextIdx < 0 || nextIdx >= calc.alternatives.length || nextIdx === activeIdx) return;
    hapticSelect();
    setSwipeDir(nextIdx > activeIdx ? 1 : -1);
    setSelectedOffset(nextIdx);
    setSwipeEpoch((e) => e + 1);
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!calc || calc.alternatives.length <= 1) return;
    const threshold = 38;
    const velocityThreshold = 260;
    if (info.offset.x < -threshold || info.velocity.x < -velocityThreshold) {
      selectAlternative(activeIdx + 1);
    } else if (info.offset.x > threshold || info.velocity.x > velocityThreshold) {
      selectAlternative(activeIdx - 1);
    }
  };

  const handleSwap = () => {
    if (!fromId && !toId) return;
    hapticImpact('light');
    setSwapCount((c) => c + 1);
    const prevFrom = fromId;
    onChangeFrom(toId);
    onChangeTo(prevFrom);
    setOpenField(null);
    setSwipeDir(0);
    setSelectedOffset(null);
  };

  const handleShare = () => {
    if (!activeTrip || !fromId || !toId) return;
    hapticImpact('medium');
    const fromName = stationMap.get(fromId)?.name ?? '';
    const toName = stationMap.get(toId)?.name ?? '';
    const walk = getEdgeWalks(activeTrip).before;
    const walkText = walk ? `Перехід на «${walk.toStation.name}» ~${walk.walkMinutes} хв · ` : '';
    const text = `Вчасно · Метро Харків\n${fromName} → ${toName}\n${walkText}Посадка о ${formatMin(
      activeTrip.boardFirstTrainMin
    )} · Прибуття о ${formatMin(activeTrip.exitSurfaceMin)} (${activeTrip.totalMinutes} хв)`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(
      'https://t.me/vchasno_khmetro_bot'
    )}&text=${encodeURIComponent(text)}`;
    const tg = getTg();
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank');
    }
  };

  const handleReset = () => {
    hapticImpact('light');
    setOpenField(null);
    setSwipeDir(0);
    setSelectedOffset(null);
    onResetPlan();
  };

  const altCount = calc?.alternatives.length ?? 0;

  return (
    <div className="plan-stack">
      {/* 1. Date selector */}
      <DateSelector
        selectedDate={selectedDate}
        onChangeDate={(d) => {
          onChangeDate(d);
          setSwipeDir(0);
          setSelectedOffset(null);
        }}
        dayType={dayType}
      />

      {/* 2. Origin & Destination 2-step combo fields */}
      <div className="stations-stack">
        <StationComboField
          label="Початкова станція"
          placeholder="Звідки їдемо?"
          lines={data.lines}
          selectedId={fromId}
          isOpen={openField === 'from'}
          onOpenChange={(open) => setOpenField(open ? 'from' : null)}
          onSelect={(id) => {
            onChangeFrom(id);
            setSwipeDir(0);
            setSelectedOffset(null);
          }}
          onKeyboardOpenChange={onKeyboardOpenChange}
        />

        {!openField && (fromId || toId) && (
          <div className="swap-float-anchor">
            <button
              type="button"
              className="swap-float-btn"
              onClick={handleSwap}
              style={{ transform: `rotate(${swapCount * 180}deg)` }}
              aria-label="Поміняти станції місцями"
            >
              <ArrowUpDown size={16} />
            </button>
          </div>
        )}

        <StationComboField
          label="Кінцева станція"
          placeholder="Куди прямуємо?"
          lines={data.lines}
          selectedId={toId}
          isOpen={openField === 'to'}
          onOpenChange={(open) => setOpenField(open ? 'to' : null)}
          onSelect={(id) => {
            onChangeTo(id);
            setSwipeDir(0);
            setSelectedOffset(null);
          }}
          onKeyboardOpenChange={onKeyboardOpenChange}
        />
      </div>

      {/* 3. Inline expandable dual time control with АБО */}
      <TimeModeCard
        selectedDate={selectedDate}
        timeMode={timeMode}
        targetTime={targetTime}
        onChangeTimeModeAndValue={(mode, time) => {
          onChangeTimeModeAndValue(mode, time);
          setSwipeDir(0);
          setSelectedOffset(null);
        }}
      />

      {/* 3. Calculated result card */}
      {fromId && toId && fromId === toId ? (
        <div
          className="glass-card"
          style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}
        >
          Оберіть різні початкову та кінцеву станції
        </div>
      ) : hubWalk ? (
        <div
          className="glass-card"
          style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}
        >
          Це один пересадковий вузол: пішки переходом ~{hubWalk.minutes} хв, поїзд не потрібен
        </div>
      ) : activeTrip && calc ? (
        <div className="glass-card tab-pane">
          {calc.afterCloseNotice && (
            <div className="warn-banner" style={{ marginTop: 0, marginBottom: 12 }}>
              <strong>Вхід у метро вже зачинений:</strong> вестибюлі працюють до 22:00. Показано
              останній рейс дня (потрібно зайти до 22:00).
            </div>
          )}

          {/* Unified 3-button capsule with pure GPU translate3d lens */}
          {altCount > 1 && (
            <div className="alt-tabs-wrap">
              <div
                className="alt-tabs"
                style={{ gridTemplateColumns: `repeat(${altCount}, 1fr)` }}
              >
                <span
                  className="seg-lens"
                  style={{
                    width: `${100 / altCount}%`,
                    transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
                  }}
                />
                {calc.alternatives.map((opt, idx) => {
                  const label =
                    idx < calc.recommendedIndex
                      ? 'Раніше'
                      : idx === calc.recommendedIndex
                        ? 'Оптимально'
                        : 'Наступний';
                  const isSel = idx === activeIdx;
                  return (
                    <button
                      key={`${opt.boardFirstTrainMin}-${opt.transfersCount}`}
                      type="button"
                      className={`alt-tab ${isSel ? 'selected' : ''}`}
                      onClick={() => selectAlternative(idx)}
                    >
                      <div className="alt-tab-label">{label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Swipeable trip content: only animates slide on swipe/tab click (not on slider drag!) */}
          <div className="swipe-stage">
            <AnimatePresence mode="wait" custom={swipeDir} initial={false}>
              <motion.div
                key={swipeEpoch}
                custom={swipeDir}
                variants={SWIPE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.17, ease: EASE_OUT }}
                drag={altCount > 1 ? 'x' : false}
                dragDirectionLock
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.16}
                onDragEnd={handleDragEnd}
              >
                <div className="hero-summary-block">
                  <div className="hero-summary">
                    <div>
                      <div className="hero-enter-label">
                        {activeTrip.clampedTo22Close
                          ? 'Зайти у вестибюль до'
                          : edgeWalks?.before
                            ? 'Початок переходу'
                            : 'Посадка на платформі'}
                      </div>
                      <div className="hero-enter-time">{formatMin(activeTrip.enterLobbyMin)}</div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div className="hero-enter-label">Прибуття</div>
                      <div className="hero-enter-time">{formatMin(activeTrip.exitSurfaceMin)}</div>
                    </div>
                  </div>

                  <div className="hero-meta-row">
                    <span className="hero-delta">У дорозі {activeTrip.totalMinutes} хв</span>
                    {timeMode === 'arriveBy' && (
                      <span
                        className={`hero-delta ${activeTrip.deltaFromTargetMin <= 0 ? 'ontime' : 'late'}`}
                      >
                        {activeTrip.deltaFromTargetMin === 0
                          ? 'Точно в ціль'
                          : activeTrip.deltaFromTargetMin < 0
                            ? `Раніше на ${Math.abs(activeTrip.deltaFromTargetMin)} хв`
                            : `Пізніше на +${activeTrip.deltaFromTargetMin} хв`}
                      </span>
                    )}
                  </div>
                </div>

                {activeTrip.smartHint && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '9px 12px',
                      borderRadius: 12,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent-primary)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      marginBottom: 12,
                    }}
                  >
                    <Sparkles size={15} style={{ flexShrink: 0 }} />
                    <span>{activeTrip.smartHint}</span>
                  </div>
                )}

                <div className="timeline">
                  {edgeWalks?.before && (
                    <div className="transfer-pill">
                      <span>
                        Перехід на «{edgeWalks.before.toStation.name}»:{' '}
                        <strong>{edgeWalks.before.walkMinutes} хв</strong>
                      </span>
                    </div>
                  )}
                  {activeTrip.legs.map((leg, i) => {
                    const prevTransfer = i > 0 ? activeTrip.transfers[i - 1] : null;
                    const transferTotalMin = prevTransfer
                      ? prevTransfer.walkMinutes + prevTransfer.waitMinutes
                      : 0;
                    const legDurationMin = leg.arriveMin - leg.departMin;

                    return (
                      <div
                        key={`${leg.line.id}-${i}`}
                        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                      >
                        {prevTransfer && (
                          <div className="transfer-pill">
                            <span>
                              Пересадка: <strong>{transferTotalMin} хв</strong>
                            </span>
                          </div>
                        )}

                        <div className="leg-block">
                          <div className="leg-bar" style={{ backgroundColor: leg.line.color }} />
                          <div className="leg-body">
                            <div className="leg-row">
                              <span>{leg.fromStation.name}</span>
                              <span>{formatMin(leg.departMin)}</span>
                            </div>
                            <div className="leg-meta-row">
                              <span className="leg-meta">
                                у напрямку «{leg.directionTerminal.name}»
                              </span>
                              <span className="leg-duration">{legDurationMin} хв</span>
                            </div>
                            <div className="leg-row">
                              <span>{leg.toStation.name}</span>
                              <span>{formatMin(leg.arriveMin)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {edgeWalks?.after && (
                    <div className="transfer-pill">
                      <span>
                        Перехід на «{edgeWalks.after.toStation.name}»:{' '}
                        <strong>{edgeWalks.after.walkMinutes} хв</strong>
                      </span>
                    </div>
                  )}
                </div>

                {activeTrip.requiresBefore22Entry && (
                  <div className="warn-banner">
                    <strong>Увага (рейс після 22:00):</strong> вестибюлі станцій метрополітену
                    зачиняються о 22:00. Щоб потрапити на цей поїзд, зайдіть на станцію до 22:00.
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="result-footer">
            <button
              type="button"
              className={`chip-btn ${activeReminder ? 'active' : ''}`}
              onClick={() => {
                hapticSelect();
                setReminderOpen(true);
              }}
            >
              {activeReminder ? <BellRing size={14} /> : <Bell size={14} />}
              {activeReminder ? `За ${activeReminder.leadMin} хв` : 'Нагадати'}
            </button>

            <button
              type="button"
              className="chip-btn"
              onClick={handleReset}
              aria-label="Скинути введені дані"
            >
              <RotateCcw size={14} />
              Скинути
            </button>

            <button type="button" className="chip-btn" onClick={handleShare}>
              <Share2 size={14} />
              Поділитися
            </button>
          </div>
        </div>
      ) : null}

      <div className="plan-source-note">
        Розклад синхронізовано з metro.kharkiv.ua (оновлено{' '}
        {data.updatedAt
          ? new Date(data.updatedAt).toLocaleDateString('uk-UA', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            })
          : '—'}
        ). У зв’язку з воєнним станом можливі оперативні зміни у графіку руху. Незалежний
        авторський проєкт.
      </div>

      <ReminderModal
        open={reminderOpen}
        onClose={() => setReminderOpen(false)}
        selectedDate={selectedDate}
        fromName={fromId ? stationMap.get(fromId)?.name ?? '' : ''}
        toName={toId ? stationMap.get(toId)?.name ?? '' : ''}
        trip={activeTrip}
        tripKey={tripKey}
        reminder={activeReminder}
        onScheduled={(next) =>
          setReminders((prev) => [...prev.filter((r) => r.tripKey !== next.tripKey), next])
        }
        onCancelled={(id) => setReminders((prev) => prev.filter((r) => r.id !== id))}
      />
    </div>
  );
}
