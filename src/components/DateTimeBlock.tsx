import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Flag,
  Play,
  X,
} from 'lucide-react';
import type { DayType, TimeMode } from '../types';
import { hapticImpact, hapticSelect } from '../lib/telegram';

interface DateTimeBlockProps {
  selectedDate: Date;
  onChangeDate: (date: Date) => void;
  dayType: DayType;
  timeMode: TimeMode;
  targetTime: string;
  onChangeTimeModeAndValue: (mode: TimeMode, time: string) => void;
}

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const MONTHS_UA = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

const METRO_OPEN_MIN = 5 * 60 + 30; // 05:30
const DEPART_MAX_MIN = 22 * 60; // 22:00
const ARRIVE_MAX_MIN = 23 * 60 + 59; // 23:59

function stripTime(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function addDays(base: Date, days: number): Date {
  const d = stripTime(base);
  d.setDate(d.getDate() + days);
  return d;
}

function formatDateHeading(date: Date, today: Date): string {
  if (isSameDay(date, today)) {
    const sub = date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
    return `Сьогодні, ${sub}`;
  }
  if (isSameDay(date, addDays(today, 1))) {
    const sub = date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
    return `Завтра, ${sub}`;
  }
  return date.toLocaleDateString('uk-UA', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
}

function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function minutesToHHMM(total: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function hhmmToMinutes(val: string): number {
  const [hStr, mStr] = val.split(':');
  const h = Math.max(0, Math.min(23, Number(hStr) || 0));
  const m = Math.max(0, Math.min(59, Number(mStr) || 0));
  return h * 60 + m;
}

function formatTypedTime(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function finalizeTypedTime(raw: string, fallback: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return fallback;

  let h = 0;
  let m = 0;
  if (digits.length <= 2) {
    h = Number(digits);
    m = 0;
  } else if (digits.length === 3) {
    h = Number(digits.slice(0, 1));
    m = Number(digits.slice(1, 3));
  } else {
    h = Number(digits.slice(0, 2));
    m = Number(digits.slice(2, 4));
  }

  h = Math.max(0, Math.min(23, h));
  m = Math.max(0, Math.min(59, m));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function DateTimeBlock({
  selectedDate,
  onChangeDate,
  dayType,
  timeMode,
  targetTime,
  onChangeTimeModeAndValue,
}: DateTimeBlockProps) {
  const today = stripTime(new Date());
  const isToday = isSameDay(selectedDate, today);

  const [calOpen, setCalOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(
    new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );

  const [timeExpanded, setTimeExpanded] = useState(false);
  // Local live display value while dragging slider so route card doesn't flash/re-render mid-drag!
  const [liveTime, setLiveTime] = useState(targetTime);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);

  const timeCardRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const liveTimeRef = useRef(targetTime);

  useEffect(() => {
    if (!isEditingText && !isDraggingSlider) {
      setLiveTime(targetTime);
      liveTimeRef.current = targetTime;
    }
  }, [targetTime, isEditingText, isDraggingSlider]);

  useEffect(() => {
    if (!timeExpanded) return;
    const onPointerDown = (e: PointerEvent) => {
      if (timeCardRef.current && !timeCardRef.current.contains(e.target as Node)) {
        setTimeExpanded(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [timeExpanded]);

  const currentMin = nowMinutes();
  const sliderMax = timeMode === 'departAt' ? DEPART_MAX_MIN : ARRIVE_MAX_MIN;
  const todayAfterDepartClose = isToday && timeMode === 'departAt' && currentMin >= DEPART_MAX_MIN;
  const sliderMin = isToday
    ? todayAfterDepartClose
      ? METRO_OPEN_MIN
      : Math.min(currentMin, sliderMax)
    : METRO_OPEN_MIN;

  const displayedClock = isEditingText ? liveTime : isDraggingSlider ? liveTime : targetTime;
  const currentValMin = hhmmToMinutes(displayedClock);
  const sliderVal = Math.max(sliderMin, Math.min(sliderMax, currentValMin));
  const sliderPct =
    sliderMax > sliderMin ? ((sliderVal - sliderMin) / (sliderMax - sliderMin)) * 100 : 100;

  const openCalendar = () => {
    hapticSelect();
    setTimeExpanded(false);
    setViewMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setCalOpen(true);
  };

  const handleHalfClick = (mode: TimeMode) => {
    hapticSelect();
    if (mode === timeMode) {
      setTimeExpanded((prev) => !prev);
      return;
    }

    const nextMax = mode === 'departAt' ? DEPART_MAX_MIN : ARRIVE_MAX_MIN;
    let nextTime = targetTime;
    if (mode === 'departAt' && isToday && currentMin < DEPART_MAX_MIN) {
      nextTime = minutesToHHMM(currentMin);
    } else if (hhmmToMinutes(targetTime) > nextMax) {
      nextTime = minutesToHHMM(nextMax);
    }
    setLiveTime(nextTime);
    liveTimeRef.current = nextTime;
    onChangeTimeModeAndValue(mode, nextTime);
    setTimeExpanded(true);
  };

  const handleSliderInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = minutesToHHMM(Number(e.target.value));
    setIsDraggingSlider(true);
    setLiveTime(next);
    liveTimeRef.current = next;
  };

  const commitSlider = () => {
    if (!isDraggingSlider) return;
    setIsDraggingSlider(false);
    onChangeTimeModeAndValue(timeMode, liveTimeRef.current);
  };

  const handleNowClick = () => {
    hapticImpact('light');
    const nowStr = minutesToHHMM(nowMinutes());
    setLiveTime(nowStr);
    liveTimeRef.current = nowStr;
    onChangeTimeModeAndValue(timeMode, nowStr);
  };

  const commitTypedInput = () => {
    const normalized = finalizeTypedTime(liveTime, targetTime);
    setIsEditingText(false);
    setLiveTime(normalized);
    liveTimeRef.current = normalized;
    onChangeTimeModeAndValue(timeMode, normalized);
  };

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const cells: Array<Date | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));

  const canGoPrevMonth =
    year > today.getFullYear() || (year === today.getFullYear() && month > today.getMonth());

  const activeHalfIdx = timeMode === 'departAt' ? 0 : 1;

  return (
    <>
      {/* 1. Date selector button */}
      <button type="button" className="date-trigger" onClick={openCalendar}>
        <div className="date-trigger-left">
          <div className="date-icon-wrap">
            <CalendarIcon size={17} />
          </div>
          <div>
            <div className="date-label">Дата поїздки</div>
            <div className="date-value">{formatDateHeading(selectedDate, today)}</div>
          </div>
        </div>
        <span className="day-badge">{dayType === 'weekday' ? 'Будній' : 'Вихідний'}</span>
      </button>

      {/* 2. Expandable dual mutually-exclusive time card */}
      <div
        ref={timeCardRef}
        className={`dual-time-card ${timeExpanded ? 'is-expanded' : ''}`}
        role="group"
        aria-label="Режим розрахунку та час"
      >
        <div className="dual-time-row">
          <span
            className="seg-lens"
            style={{
              width: '50%',
              transform: `translate3d(${activeHalfIdx * 100}%, 0, 0)`,
            }}
          />

          <button
            type="button"
            className={`dual-time-half ${timeMode === 'departAt' ? 'active' : ''}`}
            onClick={() => handleHalfClick('departAt')}
          >
            <span className="dual-time-title">
              <Play size={11} />
              Виїхати о
            </span>
            <span className="dual-time-clock">
              {timeMode === 'departAt' ? displayedClock : 'Обрати час'}
            </span>
          </button>

          <button
            type="button"
            className={`dual-time-half ${timeMode === 'arriveBy' ? 'active' : ''}`}
            onClick={() => handleHalfClick('arriveBy')}
          >
            <span className="dual-time-title">
              <Flag size={11} />
              Прибути до
            </span>
            <span className="dual-time-clock">
              {timeMode === 'arriveBy' ? displayedClock : 'Обрати час'}
            </span>
          </button>
        </div>

        {/* GPU-friendly reversible CSS grid drawer */}
        <div className={`collapse-grid ${timeExpanded ? 'open' : ''}`}>
          <div className="collapse-grid-inner">
            <div className="time-drawer">
              <div className="time-drawer-top">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitTypedInput();
                    inputRef.current?.blur();
                  }}
                >
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9:]*"
                    maxLength={5}
                    enterKeyHint="done"
                    aria-label="Введіть час у форматі ГГ:ХХ"
                    className="time-single-input"
                    value={liveTime}
                    onFocus={(e) => {
                      hapticSelect();
                      setIsEditingText(true);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => {
                      const formatted = formatTypedTime(e.target.value);
                      setLiveTime(formatted);
                      liveTimeRef.current = formatted;
                      if (formatted.length === 5) {
                        const normalized = finalizeTypedTime(formatted, targetTime);
                        onChangeTimeModeAndValue(timeMode, normalized);
                      }
                    }}
                    onBlur={commitTypedInput}
                  />
                </form>

                <button type="button" className="now-glass-btn" onClick={handleNowClick}>
                  Зараз
                </button>
              </div>

              <div className="time-slider-wrap">
                <input
                  type="range"
                  className="glass-slider"
                  min={sliderMin}
                  max={sliderMax}
                  step={1}
                  value={sliderVal}
                  onChange={handleSliderInput}
                  onPointerUp={commitSlider}
                  onTouchEnd={commitSlider}
                  onKeyUp={commitSlider}
                  onBlur={commitSlider}
                  style={{
                    background: `linear-gradient(to right, var(--slider-fill) 0%, var(--slider-fill) ${sliderPct}%, var(--glass-bg-inner) ${sliderPct}%, var(--glass-bg-inner) 100%)`,
                  }}
                  aria-label="Повзунок вибору часу"
                />
                <div className="time-slider-labels">
                  <span>{minutesToHHMM(sliderMin)}</span>
                  {todayAfterDepartClose && (
                    <span style={{ opacity: 0.85 }}>Вхід сьогодні до 22:00</span>
                  )}
                  <span>{minutesToHHMM(sliderMax)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Liquid Glass Modal */}
      <AnimatePresence>
        {calOpen && (
          <motion.div
            key="cal-backdrop"
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setCalOpen(false)}
          >
            <motion.div
              className="modal-glass"
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <span className="modal-title">Оберіть дату поїздки</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setCalOpen(false)}
                  aria-label="Закрити"
                >
                  <X size={17} />
                </button>
              </div>

              <div className="cal-quick-row">
                {[
                  { label: 'Сьогодні', d: today },
                  { label: 'Завтра', d: addDays(today, 1) },
                  { label: 'Післязавтра', d: addDays(today, 2) },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`chip-btn ${isSameDay(selectedDate, item.d) ? 'active' : ''}`}
                    onClick={() => {
                      hapticImpact('light');
                      onChangeDate(item.d);
                      setCalOpen(false);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="cal-nav">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!canGoPrevMonth}
                  style={{ opacity: canGoPrevMonth ? 1 : 0.35 }}
                  onClick={() => {
                    hapticSelect();
                    setViewMonth(new Date(year, month - 1, 1));
                  }}
                  aria-label="Попередній місяць"
                >
                  <ChevronLeft size={17} />
                </button>

                <span className="cal-month-label">
                  {MONTHS_UA[month]} {year}
                </span>

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    hapticSelect();
                    setViewMonth(new Date(year, month + 1, 1));
                  }}
                  aria-label="Наступний місяць"
                >
                  <ChevronRight size={17} />
                </button>
              </div>

              <div className="cal-grid">
                {WEEKDAYS_SHORT.map((wd) => (
                  <div key={wd} className="cal-weekday">
                    {wd}
                  </div>
                ))}
                {cells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} />;
                  const isPast = cell < today;
                  const isTodayCell = isSameDay(cell, today);
                  const isSel = isSameDay(cell, selectedDate);
                  const dow = cell.getDay();
                  const isWeekend = dow === 0 || dow === 6;

                  return (
                    <button
                      key={cell.toISOString()}
                      type="button"
                      disabled={isPast}
                      className={`cal-day ${isSel ? 'selected' : ''} ${isTodayCell ? 'today' : ''} ${
                        isWeekend ? 'is-weekend' : ''
                      }`}
                      onClick={() => {
                        hapticImpact('light');
                        onChangeDate(cell);
                        setCalOpen(false);
                      }}
                    >
                      {cell.getDate()}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center' }}>
                Для обраної дати діятиме:{' '}
                <strong>{dayType === 'weekday' ? 'будній графік' : 'графік вихідного дня'}</strong>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
