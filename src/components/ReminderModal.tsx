import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, BellRing, Check, Clock, X } from 'lucide-react';
import type { TripOption } from '../types';
import { formatMin } from '../lib/router';
import { getTg, hapticImpact, hapticSelect } from '../lib/telegram';
import { KineticWheelColumn } from './IosTimeWheel';

export interface ActiveReminderSummary {
  leadMin: number;
  doubleReminder: boolean;
  mainAtMs: number;
  firstAtMs: number | null;
  syncedToBot: boolean;
}

interface ReminderModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: Date;
  fromName: string;
  toName: string;
  trip: TripOption | null;
  onScheduled: (summary: ActiveReminderSummary) => void;
}

const LEAD_PRESETS = [10, 15, 20, 30, 45, 60];
const MAX_LEAD_MIN = 120; // 1..120 minutes

function formatLeadLabel(min: number): string {
  if (min < 60) return `${min} хв`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} год` : `${h} год ${String(m).padStart(2, '0')} хв`;
}

function formatClockFromMs(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function ReminderModal({
  open,
  onClose,
  selectedDate,
  fromName,
  toName,
  trip,
  onScheduled,
}: ReminderModalProps) {
  const [leadMin, setLeadMin] = useState<number>(15);
  const [doubleReminder, setDoubleReminder] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'info' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    setSubmitting(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const timing = useMemo(() => {
    if (!trip) return null;
    const base = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      0,
      0,
      0,
      0
    );
    const platformMin = trip.boardFirstTrainMin;
    const platformAtMs = base.getTime() + platformMin * 60_000;
    const mainAtMs = platformAtMs - leadMin * 60_000;
    const firstAtMs = doubleReminder ? mainAtMs - 5 * 60_000 : null;
    const nowMs = Date.now();

    return {
      platformMin,
      platformAtMs,
      mainAtMs,
      firstAtMs,
      mainInPast: mainAtMs <= nowMs + 15_000,
      firstInPast: firstAtMs !== null && firstAtMs <= nowMs + 15_000,
    };
  }, [trip, selectedDate, leadMin, doubleReminder]);

  const handleConfirm = async () => {
    if (!trip || !timing || timing.mainInPast) return;
    hapticImpact('medium');
    setSubmitting(true);
    setStatusMsg(null);

    const apiUrl =
      (import.meta.env.VITE_REMINDER_API_URL as string | undefined)?.trim() ||
      'https://vchasno-reminders.timofey23092004.workers.dev';
    const tg = getTg();
    const payload = {
      initData: tg?.initData ?? '',
      chatId: tg?.initDataUnsafe?.user?.id ?? null,
      fromName,
      toName,
      boardTime: formatMin(trip.boardFirstTrainMin),
      arriveTime: formatMin(trip.exitSurfaceMin),
      leadMin,
      doubleReminder: doubleReminder && !timing.firstInPast,
      firstAtMs: doubleReminder && !timing.firstInPast ? timing.firstAtMs : null,
      mainAtMs: timing.mainAtMs,
    };

    if (apiUrl) {
      try {
        const res = await fetch(`${apiUrl.replace(/\/$/, '')}/api/reminders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const summary: ActiveReminderSummary = {
          leadMin,
          doubleReminder: payload.doubleReminder,
          mainAtMs: timing.mainAtMs,
          firstAtMs: payload.firstAtMs,
          syncedToBot: true,
        };
        onScheduled(summary);
        setStatusMsg({
          kind: 'ok',
          text: payload.firstAtMs
            ? `Готово! Бот нагадає о ${formatClockFromMs(payload.firstAtMs)} та ${formatClockFromMs(
                timing.mainAtMs
              )}.`
            : `Готово! Бот надішле нагадування у чат о ${formatClockFromMs(timing.mainAtMs)}.`,
        });
        window.setTimeout(() => onClose(), 1200);
      } catch {
        setStatusMsg({
          kind: 'err',
          text: 'Не вдалося зв’язатися із сервером бота. Спробуйте ще раз трохи згодом.',
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // No bot backend URL configured yet — save locally & inform honestly
    const summary: ActiveReminderSummary = {
      leadMin,
      doubleReminder: payload.doubleReminder,
      mainAtMs: timing.mainAtMs,
      firstAtMs: payload.firstAtMs,
      syncedToBot: false,
    };
    onScheduled(summary);
    setSubmitting(false);
    setStatusMsg({
      kind: 'info',
      text: `Час збережено (${
        payload.firstAtMs
          ? `${formatClockFromMs(payload.firstAtMs)} і ${formatClockFromMs(timing.mainAtMs)}`
          : formatClockFromMs(timing.mainAtMs)
      }). Для відправки ботом у чат потрібно підключити сервер нагадувань.`,
    });
  };

  return createPortal(
    <AnimatePresence>
      {open && trip && timing && (
        <motion.div
          key="rem-backdrop"
          className="rem-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
          onClick={onClose}
        >
          <motion.div
            key="rem-sheet"
            className="rem-sheet"
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              scale: 0.94,
              y: 16,
              transition: { duration: 0.16, ease: 'easeIn' },
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Налаштування нагадування"
          >
            <div className="rem-header">
              <div className="rem-header-title">
                <BellRing size={17} />
                <span>Нагадати про поїздку</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  hapticSelect();
                  onClose();
                }}
                aria-label="Закрити"
              >
                <X size={17} />
              </button>
            </div>

            {/* Route & platform boarding summary */}
            <div className="rem-route-pill">
              <div className="rem-route-names">
                {fromName} → {toName}
              </div>
              <div className="rem-route-sub">
                <Clock size={12} />
                <span>Посадка на платформі о {formatMin(trip.boardFirstTrainMin)}</span>
              </div>
            </div>

            {/* Lead time selector */}
            <div className="rem-lead-section">
              <div className="rem-section-label">За скільки до посадки нагадати?</div>

              <div className="rem-presets">
                {LEAD_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`rem-preset-chip ${leadMin === m ? 'active' : ''}`}
                    onClick={() => {
                      hapticSelect();
                      setLeadMin(m);
                    }}
                  >
                    {m} хв
                  </button>
                ))}
              </div>

              <div className="rem-wheel-wrap">
                <KineticWheelColumn
                  count={MAX_LEAD_MIN}
                  value={leadMin - 1}
                  loop={false}
                  width={180}
                  formatItem={(idx) => formatLeadLabel(idx + 1)}
                  isOpen={open}
                  ariaLabel="Час нагадування до посадки"
                  onValueTick={(idx) => setLeadMin(idx + 1)}
                  onSettled={(idx) => setLeadMin(idx + 1)}
                />
              </div>
            </div>

            {/* Double reminder checkbox (+5 min earlier to get ready) */}
            <button
              type="button"
              role="checkbox"
              aria-checked={doubleReminder}
              className={`rem-double-row ${doubleReminder ? 'checked' : ''}`}
              onClick={() => {
                hapticSelect();
                setDoubleReminder((v) => !v);
              }}
            >
              <span className={`rem-checkbox ${doubleReminder ? 'checked' : ''}`}>
                {doubleReminder && <Check size={13} strokeWidth={3} />}
              </span>
              <div className="rem-double-text">
                <div className="rem-double-title">Подвійне нагадування</div>
                <div className="rem-double-sub">
                  Спочатку бот напише ще на 5 хв раніше — щоб спокійно зібратися
                </div>
              </div>
            </button>

            {/* Live reminder schedule preview */}
            <div className="rem-preview-box">
              {timing.mainInPast ? (
                <div className="rem-warn">
                  Обраний час нагадування вже минув — зменшіть інтервал або оберіть інший рейс.
                </div>
              ) : (
                <>
                  {doubleReminder && timing.firstAtMs !== null && !timing.firstInPast && (
                    <div className="rem-preview-line">
                      <span className="rem-preview-time">
                        {formatClockFromMs(timing.firstAtMs)}
                      </span>
                      <span className="rem-preview-desc">
                        Перше нагадування · час збиратися (+5 хв)
                      </span>
                    </div>
                  )}
                  <div className="rem-preview-line is-main">
                    <span className="rem-preview-time">{formatClockFromMs(timing.mainAtMs)}</span>
                    <span className="rem-preview-desc">
                      Виходити на «{fromName}» (за {formatLeadLabel(leadMin)} до поїзда)
                    </span>
                  </div>
                </>
              )}
            </div>

            {statusMsg && (
              <div className={`rem-status rem-status-${statusMsg.kind}`}>{statusMsg.text}</div>
            )}

            <button
              type="button"
              className="rem-submit-btn"
              disabled={submitting || timing.mainInPast}
              onClick={handleConfirm}
            >
              <Bell size={16} />
              <span>{submitting ? 'Надсилаємо боту...' : 'Поставити нагадування'}</span>
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
