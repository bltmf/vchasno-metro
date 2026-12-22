import { useMemo, useState } from 'react';
import { ArrowUpDown, Share2, Sparkles } from 'lucide-react';
import type { DayType, ScheduleData, Station, TimeMode } from '../types';
import { calculateTrips, formatMin } from '../lib/router';
import { getTg, hapticImpact, hapticSelect } from '../lib/telegram';
import { DateTimeBlock } from './DateTimeBlock';
import { StationComboField } from './StationComboField';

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
  // During operating hours, default to ~45 min ahead rounded to 5 min; late night -> 09:00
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
      {/* 1. Date & dual mutually-exclusive time controls */}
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

        {!openField && (fromId || toId) && (
          <button
            type="button"
            className="swap-float-btn"
            onClick={handleSwap}
            aria-label="Поміняти станції місцями"
          >
            <ArrowUpDown size={16} />
          </button>
        )}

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
      {fromId && toId && fromId === toId && (
        <div
          className="glass-card"
          style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}
        >
          Оберіть різні початкову та кінцеву станції
        </div>
      )}

      {activeTrip && calc && (
        <div className="glass-card">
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
                return (
                  <button
                    key={`${opt.boardFirstTrainMin}-${opt.transfersCount}`}
                    type="button"
                    className={`alt-tab ${idx === activeIdx ? 'selected' : ''}`}
                    onClick={() => {
                      hapticSelect();
                      setSelectedOffset(idx);
                    }}
                  >
                    <div className="alt-tab-tag">{label}</div>
                    <div className="alt-tab-time">
                      {formatMin(opt.enterLobbyMin)} → {formatMin(opt.exitSurfaceMin)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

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
                <div
                  key={`${leg.line.id}-${i}`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  {prevTransfer && (
                    <div className="transfer-pill">
                      <span>
                        Пересадка {prevTransfer.fromStation.name} → {prevTransfer.toStation.name} (
                        {prevTransfer.walkMinutes} хв)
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
                </div>
              );
            })}
          </div>

          {activeTrip.requiresBefore22Entry && (
            <div className="warn-banner">
              <strong>Увага (рейс після 22:00):</strong> вестибюлі станцій метрополітену зачиняються
              о 22:00. Щоб потрапити на цей поїзд, зайдіть на станцію до 22:00.
            </div>
          )}

          <div className="result-footer">
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                hapticSelect();
                onCycleBuffer();
                setSelectedOffset(null);
              }}
            >
              Запас на вхід: {bufferMin === 0 ? '0 хв' : `+${bufferMin} хв`}
            </button>

            <button type="button" className="chip-btn" onClick={handleShare}>
              <Share2 size={14} />
              Поділитися
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
