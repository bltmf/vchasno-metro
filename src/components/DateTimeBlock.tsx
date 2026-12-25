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
import { kyivNow } from '../lib/kyivTime';
import { hapticImpact, hapticSelect } from '../lib/telegram';
import { IosTimeWheel } from './IosTimeWheel';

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

function parseHHMM(val: string): { hour: number; minute: number } {
  const [hStr, mStr] = val.split(':');
  return {
    hour: Math.max(0, Math.min(23, Number(hStr) || 0)),
    minute: Math.max(0, Math.min(59, Number(mStr) || 0)),
  };
}

function toHHMM(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function DateTimeBlock({
  selectedDate,
  onChangeDate,
  dayType,
  timeMode,
  targetTime,
  onChangeTimeModeAndValue,
}: DateTimeBlockProps) {
  const today = stripTime(kyivNow());
  const isToday = isSameDay(selectedDate, today);

  const [calOpen, setCalOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(
    new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );

  const [timeExpanded, setTimeExpanded] = useState(false);
  // Live wheel display while scrolling so route card below doesn't flicker mid-spin
  const [liveTime, setLiveTime] = useState(targetTime);

  const timeCardRef = useRef<HTMLDivElement | null>(null);
  const liveTimeRef = useRef(targetTime);

  useEffect(() => {
    setLiveTime(targetTime);
    liveTimeRef.current = targetTime;
  }, [targetTime]);

  useEffect(() => {
    if (!timeExpanded) return;
    const onPointerDown = (e: PointerEvent) => {
      if (timeCardRef.current && !timeCardRef.current.contains(e.target as Node)) {
        onChangeTimeModeAndValue(timeMode, liveTimeRef.current);
        setTimeExpanded(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [timeExpanded, timeMode, onChangeTimeModeAndValue]);

  const { hour: wheelHour, minute: wheelMinute } = parseHHMM(liveTime);

  const openCalendar = () => {
    hapticSelect();
    setTimeExpanded(false);
    setViewMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setCalOpen(true);
  };

  const handleHalfClick = (mode: TimeMode) => {
    hapticSelect();
    if (mode === timeMode) {
      if (timeExpanded) {
        onChangeTimeModeAndValue(timeMode, liveTimeRef.current);
        setTimeExpanded(false);
      } else {
        setTimeExpanded(true);
      }
      return;
    }

    let nextTime = liveTimeRef.current;
    if (mode === 'departAt' && isToday) {
      const n = kyivNow();
      if (n.getHours() < 22) {
        nextTime = toHHMM(n.getHours(), n.getMinutes());
      }
    }
    setLiveTime(nextTime);
    liveTimeRef.current = nextTime;
    onChangeTimeModeAndValue(mode, nextTime);
    setTimeExpanded(true);
  };

  const handleNowClick = () => {
    hapticImpact('light');
    const n = kyivNow();
    const nowStr = toHHMM(n.getHours(), n.getMinutes());
    setLiveTime(nowStr);
    liveTimeRef.current = nowStr;
    onChangeTimeModeAndValue(timeMode, nowStr);
  };

  const handleDoneClick = () => {
    hapticImpact('light');
    onChangeTimeModeAndValue(timeMode, liveTimeRef.current);
    setTimeExpanded(false);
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

      {/* 2. Expandable dual mutually-exclusive time card with iOS Clock wheel */}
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
              {timeMode === 'departAt' ? liveTime : 'Обрати час'}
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
              {timeMode === 'arriveBy' ? liveTime : 'Обрати час'}
            </span>
          </button>
        </div>

        {/* Expanded inner active pill with centered iOS UIPickerView drum */}
        <div className={`collapse-grid ${timeExpanded ? 'open' : ''}`}>
          <div className="collapse-grid-inner">
            <div className="time-wheel-pill">
              <div className="time-wheel-hint">
                Оберіть лише час виїзду або час прибуття — обидва одночасно задати не можна.
              </div>
              <IosTimeWheel
                hour={wheelHour}
                minute={wheelMinute}
                isOpen={timeExpanded}
                onLiveChange={(h, m) => {
                  const next = toHHMM(h, m);
                  setLiveTime(next);
                  liveTimeRef.current = next;
                }}
                onCommit={(h, m) => {
                  const next = toHHMM(h, m);
                  setLiveTime(next);
                  liveTimeRef.current = next;
                  onChangeTimeModeAndValue(timeMode, next);
                }}
              />

              <div className="time-wheel-footer">
                <button type="button" className="time-wheel-now-btn" onClick={handleNowClick}>
                  Зараз
                </button>
                <button type="button" className="time-wheel-done-btn" onClick={handleDoneClick}>
                  Готово
                </button>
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
