import { useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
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

function getCurrentTimePlus(addMin: number): string {
  const d = new Date(Date.now() + addMin * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function parseHHMM(val: string): { h: number; m: number } {
  const [hStr, mStr] = val.split(':');
  return { h: Number(hStr) || 0, m: Number(mStr) || 0 };
}

function formatHHMM(h: number, m: number): string {
  const nh = ((h % 24) + 24) % 24;
  const nm = ((m % 60) + 60) % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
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
  const [calOpen, setCalOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(
    new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );

  const [timeModalMode, setTimeModalMode] = useState<TimeMode | null>(null);
  const [draftTime, setDraftTime] = useState<string>(targetTime);

  const openCalendar = () => {
    hapticSelect();
    setViewMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setCalOpen(true);
  };

  const openTimeModal = (mode: TimeMode) => {
    hapticSelect();
    // Immediately switch mode on tap (mutually exclusive) and open picker
    const initial =
      mode !== timeMode && mode === 'departAt' && isSameDay(selectedDate, today)
        ? getCurrentTimePlus(0)
        : targetTime;
    onChangeTimeModeAndValue(mode, initial);
    setDraftTime(initial);
    setTimeModalMode(mode);
  };

  // Build calendar cells for viewMonth (Monday-first)
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const cells: Array<Date | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));

  const canGoPrevMonth =
    year > today.getFullYear() || (year === today.getFullYear() && month > today.getMonth());

  const { h: draftH, m: draftM } = parseHHMM(draftTime);

  const adjustDraft = (dh: number, dm: number) => {
    hapticSelect();
    const total = ((draftH * 60 + draftM + dh * 60 + dm) % 1440 + 1440) % 1440;
    const next = formatHHMM(Math.floor(total / 60), total % 60);
    setDraftTime(next);
    if (timeModalMode) onChangeTimeModeAndValue(timeModalMode, next);
  };

  const applyPreset = (val: string) => {
    hapticImpact('light');
    setDraftTime(val);
    if (timeModalMode) onChangeTimeModeAndValue(timeModalMode, val);
  };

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

      {/* 2. Dual mutually-exclusive time mode + time button */}
      <div className="dual-time-pill" role="group" aria-label="Режим розрахунку та час">
        <button
          type="button"
          className={`dual-time-half ${timeMode === 'departAt' ? 'active' : ''}`}
          onClick={() => openTimeModal('departAt')}
        >
          <span className="dual-time-title">
            <Play size={11} />
            Виїхати о
          </span>
          <span className="dual-time-clock">
            {timeMode === 'departAt' ? targetTime : 'Обрати час'}
          </span>
        </button>

        <button
          type="button"
          className={`dual-time-half ${timeMode === 'arriveBy' ? 'active' : ''}`}
          onClick={() => openTimeModal('arriveBy')}
        >
          <span className="dual-time-title">
            <Flag size={11} />
            Прибути до
          </span>
          <span className="dual-time-clock">
            {timeMode === 'arriveBy' ? targetTime : 'Обрати час'}
          </span>
        </button>
      </div>

      {/* Calendar Glass Modal */}
      {calOpen && (
        <div className="modal-backdrop" onClick={() => setCalOpen(false)}>
          <div className="modal-glass" onClick={(e) => e.stopPropagation()}>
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
                const isToday = isSameDay(cell, today);
                const isSel = isSameDay(cell, selectedDate);
                const dow = cell.getDay();
                const isWeekend = dow === 0 || dow === 6;

                return (
                  <button
                    key={cell.toISOString()}
                    type="button"
                    disabled={isPast}
                    className={`cal-day ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''} ${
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
          </div>
        </div>
      )}

      {/* Time Picker Glass Modal */}
      {timeModalMode && (
        <div className="modal-backdrop" onClick={() => setTimeModalMode(null)}>
          <div className="modal-glass" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Clock size={17} />
                {timeModalMode === 'arriveBy' ? 'Прибути до' : 'Виїхати о'}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setTimeModalMode(null)}
                aria-label="Закрити"
              >
                <X size={17} />
              </button>
            </div>

            <div className="time-stepper-wrap">
              <div className="time-col">
                <button
                  type="button"
                  className="time-step-btn"
                  onClick={() => adjustDraft(1, 0)}
                  aria-label="+1 година"
                >
                  <ChevronUp size={20} />
                </button>
                <div className="time-digit-box">{String(draftH).padStart(2, '0')}</div>
                <button
                  type="button"
                  className="time-step-btn"
                  onClick={() => adjustDraft(-1, 0)}
                  aria-label="-1 година"
                >
                  <ChevronDown size={20} />
                </button>
              </div>

              <span className="time-colon">:</span>

              <div className="time-col">
                <button
                  type="button"
                  className="time-step-btn"
                  onClick={() => adjustDraft(0, 5)}
                  aria-label="+5 хвилин"
                >
                  <ChevronUp size={20} />
                </button>
                <div className="time-digit-box">{String(draftM).padStart(2, '0')}</div>
                <button
                  type="button"
                  className="time-step-btn"
                  onClick={() => adjustDraft(0, -5)}
                  aria-label="-5 хвилин"
                >
                  <ChevronDown size={20} />
                </button>
              </div>
            </div>

            {/* Fine +-1 min + direct native input */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="chip-btn" onClick={() => adjustDraft(0, -1)}>
                −1 хв
              </button>
              <button type="button" className="chip-btn" onClick={() => adjustDraft(0, 1)}>
                +1 хв
              </button>
              {timeModalMode === 'departAt' && (
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => applyPreset(getCurrentTimePlus(0))}
                >
                  Зараз
                </button>
              )}
              <label
                className="chip-btn"
                style={{ position: 'relative', overflow: 'hidden', cursor: 'pointer' }}
              >
                Ввести точно
                <input
                  type="time"
                  value={draftTime}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    applyPreset(e.target.value);
                  }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                  }}
                />
              </label>
            </div>

            <div className="cal-quick-row">
              {(timeModalMode === 'arriveBy'
                ? ['08:30', '09:00', '10:00', '18:00']
                : [
                    getCurrentTimePlus(0),
                    getCurrentTimePlus(15),
                    getCurrentTimePlus(30),
                    getCurrentTimePlus(60),
                  ]
              ).map((preset, idx) => {
                const label =
                  timeModalMode === 'arriveBy'
                    ? preset
                    : idx === 0
                      ? 'Зараз'
                      : idx === 1
                        ? '+15 хв'
                        : idx === 2
                          ? '+30 хв'
                          : '+1 год';
                return (
                  <button
                    key={`${label}-${preset}`}
                    type="button"
                    className={`chip-btn ${draftTime === preset ? 'active' : ''}`}
                    onClick={() => applyPreset(preset)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="primary-glass-btn"
              onClick={() => {
                hapticImpact('medium');
                onChangeTimeModeAndValue(timeModalMode, draftTime);
                setTimeModalMode(null);
              }}
            >
              Готово · {draftTime}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
