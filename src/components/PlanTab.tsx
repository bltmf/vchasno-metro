import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpDown, Share2, Sparkles } from 'lucide-react';
import type { DayType, ScheduleData, Station, TimeMode } from '../types';
import { calculateTrips, formatMin } from '../lib/router';
import { getTg, hapticImpact, hapticSelect } from '../lib/telegram';
import { DateTimeBlock } from './DateTimeBlock';
import { StationComboField } from './StationComboField';

const LENS_SPRING = { type: 'spring' as const, stiffness: 450, damping: 34, mass: 0.75 };
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface PlanTabProps {
  data: ScheduleData;
  selectedDate: Date;
  onChangeDate: (date: Date) => void;
  dayType: DayType;
  bufferMin: number;
  onCycleBuffer: () => void;
}

function getDefaultTargetTime(): string {
  const now = new Date();
  const total = now.getHours() * 60 + now.getMinutes();
  if (total >= 5 * 60 + 30 && total <= 20 * 60 + 45) {
    const rounded = Math.ceil((total + 45) / 5) * 5;
    return formatMin(rounded);
  }
  return '09:00';
}

export function PlanTab({
  data,
  selectedDate,
  onChangeDate,
  dayType,
  bufferMin,
  onCycleBuffer,
}: PlanTabProps) {
  const [timeMode, setTimeMode] = useState<TimeMode>('arriveBy');
  const [targetTime, setTargetTime] = useState<string>(getDefaultTargetTime);

  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [openField, setOpenField] = useState<'from' | 'to' | null>(null);
  const [selectedOffset, setSelectedOffset] = useState<number | null>(null);
  const [swapCount, setSwapCount] = useState<number>(0);

  const stationMap = useMemo(() => {
    const m = new Map<string, Station>();
    for (const l of data.lines) {
      for (const s of l.stations) m.set(s.id, s);
    }
    return m;
  }, [data]);

  const calc = useMemo(() => {
    if (!fromId || !toId || fromId === toId) return null;
    return calculateTrips(data, dayType, fromId, toId, timeMode, targetTime, bufferMin);
  }, [data, dayType, fromId, toId, timeMode, targetTime, bufferMin]);

  const activeIdx =
    calc && selectedOffset !== null && calc.alternatives[selectedOffset]
      ? selectedOffset
      : calc?.recommendedIndex ?? 0;

  const activeTrip = calc?.alternatives[activeIdx] ?? null;

  const handleSwap = () => {
    if (!fromId && !toId) return;
    hapticImpact('light');
    setSwapCount((c) => c + 1);
    setFromId(toId);
    setToId(fromId);
    setOpenField(null);
    setSelectedOffset(null);
  };

  const handleShare = () => {
    if (!activeTrip || !fromId || !toId) return;
    hapticImpact('medium');
    const fromName = stationMap.get(fromId)?.name ?? '';
    const toName = stationMap.get(toId)?.name ?? '';
    const enterWord = activeTrip.clampedTo22Close ? 'до' : 'о';
    const text = `Вчасно · Метро Харків\n${fromName} → ${toName}\nУ вестибюль ${enterWord} ${formatMin(
      activeTrip.enterLobbyMin
    )} · Поїзд о ${formatMin(activeTrip.boardFirstTrainMin)} · На місці о ${formatMin(
      activeTrip.exitSurfaceMin
    )}`;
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

  return (
    <div className="plan-stack">
      {/* 1. Date & inline expandable dual time control */}
      <DateTimeBlock
        selectedDate={selectedDate}
        onChangeDate={(d) => {
          onChangeDate(d);
          setSelectedOffset(null);
        }}
        dayType={dayType}
        timeMode={timeMode}
        targetTime={targetTime}
        onChangeTimeModeAndValue={(mode, time) => {
          setTimeMode(mode);
          setTargetTime(time);
          setSelectedOffset(null);
        }}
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
            setFromId(id);
            setSelectedOffset(null);
          }}
        />

        <div className="swap-float-anchor">
          <AnimatePresence>
            {!openField && (fromId || toId) && (
              <motion.button
                key="swap-btn"
                type="button"
                className="swap-float-btn"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                whileTap={{ scale: 0.88 }}
                transition={LENS_SPRING}
                onClick={handleSwap}
                aria-label="Поміняти станції місцями"
              >
                <motion.span
                  animate={{ rotate: swapCount * 180 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                  style={{ display: 'inline-flex' }}
                >
                  <ArrowUpDown size={16} />
                </motion.span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <StationComboField
          label="Кінцева станція"
          placeholder="Куди прямуємо?"
          lines={data.lines}
          selectedId={toId}
          isOpen={openField === 'to'}
          onOpenChange={(open) => setOpenField(open ? 'to' : null)}
          onSelect={(id) => {
            setToId(id);
            setSelectedOffset(null);
          }}
        />
      </div>

      {/* 3. Calculated result card */}
      <AnimatePresence mode="wait">
        {fromId && toId && fromId === toId ? (
          <motion.div
            key="same-station"
            className="glass-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}
          >
            Оберіть різні початкову та кінцеву станції
          </motion.div>
        ) : activeTrip && calc ? (
          <motion.div
            key={`result-${fromId}-${toId}`}
            className="glass-card"
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.26, ease: EASE_OUT }}
          >
            {calc.afterCloseNotice && (
              <div className="warn-banner" style={{ marginTop: 0, marginBottom: 12 }}>
                <strong>Вхід у метро вже зачинений:</strong> вестибюлі працюють до 22:00. Показано
                останній рейс дня (потрібно зайти до 22:00).
              </div>
            )}

            {calc.alternatives.length > 1 && (
              <div
                className="alt-tabs"
                style={{ gridTemplateColumns: `repeat(${calc.alternatives.length}, 1fr)` }}
              >
                {calc.alternatives.map((opt, idx) => {
                  const label =
                    idx < calc.recommendedIndex
                      ? 'Раніше'
                      : idx === calc.recommendedIndex
                        ? 'Оптимально'
                        : 'Наступний';
                  const isSel = idx === activeIdx;
                  return (
                    <motion.button
                      key={`${opt.boardFirstTrainMin}-${opt.transfersCount}`}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      className={`alt-tab ${isSel ? 'selected' : ''}`}
                      onClick={() => {
                        hapticSelect();
                        setSelectedOffset(idx);
                      }}
                    >
                      {isSel && (
                        <motion.span
                          layoutId="alt-trip-lens"
                          className="glass-lens"
                          transition={LENS_SPRING}
                        />
                      )}
                      <div className="alt-tab-tag">{label}</div>
                      <div className="alt-tab-time">
                        {formatMin(opt.enterLobbyMin)} → {formatMin(opt.exitSurfaceMin)}
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${activeTrip.boardFirstTrainMin}-${activeTrip.transfersCount}-${activeTrip.enterLobbyMin}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
              >
                <div className="hero-summary">
                  <div>
                    <div className="hero-enter-label">
                      {activeTrip.clampedTo22Close
                        ? 'Зайти у вестибюль до'
                        : bufferMin > 0
                          ? 'Зайти у вестибюль о'
                          : 'Посадка у вагон о'}
                    </div>
                    <div className="hero-enter-time">{formatMin(activeTrip.enterLobbyMin)}</div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    {timeMode === 'arriveBy' ? (
                      <span
                        className={`hero-delta ${activeTrip.deltaFromTargetMin <= 0 ? 'ontime' : 'late'}`}
                      >
                        {activeTrip.deltaFromTargetMin === 0
                          ? 'Точно в ціль'
                          : activeTrip.deltaFromTargetMin < 0
                            ? `Запас ${Math.abs(activeTrip.deltaFromTargetMin)} хв`
                            : `Пізніше на +${activeTrip.deltaFromTargetMin} хв`}
                      </span>
                    ) : (
                      <span className="hero-delta">У дорозі {activeTrip.totalMinutes} хв</span>
                    )}
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                      На виході о <strong>{formatMin(activeTrip.exitSurfaceMin)}</strong> ·{' '}
                      {activeTrip.totalMinutes} хв
                    </div>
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
                  {activeTrip.legs.map((leg, i) => {
                    const prevTransfer = i > 0 ? activeTrip.transfers[i - 1] : null;
                    return (
                      <motion.div
                        key={`${leg.line.id}-${i}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: i * 0.05, ease: EASE_OUT }}
                        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                      >
                        {prevTransfer && (
                          <div className="transfer-pill">
                            <span>
                              Пересадка {prevTransfer.fromStation.name} →{' '}
                              {prevTransfer.toStation.name} ({prevTransfer.walkMinutes} хв)
                            </span>
                            <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                              очікування: <strong>{prevTransfer.waitMinutes} хв</strong>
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
                            <div className="leg-meta">
                              Лінія {leg.line.number} · у напрямку «{leg.directionTerminal.name}» (
                              {leg.stopsCount}{' '}
                              {leg.stopsCount === 1
                                ? 'перегін'
                                : leg.stopsCount < 5
                                  ? 'перегони'
                                  : 'перегонів'}
                              , {leg.arriveMin - leg.departMin} хв)
                            </div>
                            <div className="leg-row">
                              <span>{leg.toStation.name}</span>
                              <span>{formatMin(leg.arriveMin)}</span>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                {activeTrip.requiresBefore22Entry && (
                  <div className="warn-banner">
                    <strong>Увага (рейс після 22:00):</strong> вестибюлі станцій метрополітену
                    зачиняються о 22:00. Щоб потрапити на цей поїзд, зайдіть на станцію до 22:00.
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="result-footer">
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                className="chip-btn"
                onClick={() => {
                  hapticSelect();
                  onCycleBuffer();
                  setSelectedOffset(null);
                }}
              >
                Запас на вхід: {bufferMin === 0 ? '0 хв' : `+${bufferMin} хв`}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                className="chip-btn"
                onClick={handleShare}
              >
                <Share2 size={14} />
                Поділитися
              </motion.button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
