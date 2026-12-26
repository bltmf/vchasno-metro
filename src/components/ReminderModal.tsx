import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, BellOff, BellRing, Check, Clock, X } from 'lucide-react';
import type { TripOption } from '../types';
import { formatKyivClock, kyivTimeToMs } from '../lib/kyivTime';
import {
  cancelReminder,
  createReminder,
  type ActiveReminder,
  type ReminderError,
} from '../lib/reminders';
import { formatMin, getEdgeWalks } from '../lib/router';
import { hapticImpact, hapticSelect } from '../lib/telegram';
import { KineticWheelColumn } from './IosTimeWheel';

interface ReminderModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: Date;
  fromName: string;
  toName: string;
  trip: TripOption | null;
  tripKey: string;
  /** Reminder already set for this trip */
  reminder: ActiveReminder | null;
  onScheduled: (reminder: ActiveReminder) => void;
  onCancelled: (id: string) => void;
}

const LEAD_PRESETS = [10, 15, 20, 30, 45, 60];
const MAX_LEAD_MIN = 120; // 1..120 minutes

const ERROR_TEXT: Record<ReminderError, string> = {
  cannot_message:
    'Бот не може вам написати. Відкрийте чат @vchasno_khmetro_bot, натисніть «Старт» і спробуйте ще раз.',
  too_many:
    'Можна встановити не більше 5 активних нагадувань. Скасуйте зайві (команда /reminders у чаті) та спробуйте ще раз.',
  in_past: 'Обраний час нагадування вже минув — зменшіть інтервал або оберіть інший рейс.',
  no_auth:
    'Щоб ставити нагадування, відкрийте «Вчасно» через кнопку меню в чаті @vchasno_khmetro_bot.',
  auth_expired:
    'Сесія Telegram застаріла — закрийте мінідодаток і відкрийте його заново.',
  unavailable: 'Не вдалося зв’язатися із сервером бота. Спробуйте ще раз трохи згодом.',
};

function formatLeadLabel(min: number): string {
  if (min < 60) return `${min} хв`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} год` : `${h} год ${String(m).padStart(2, '0')} хв`;
}

export function ReminderModal({
  open,
  onClose,
  selectedDate,
  fromName,
  toName,
  trip,
  tripKey,
  reminder,
  onScheduled,
  onCancelled,
}: ReminderModalProps) {
  const [leadMin, setLeadMin] = useState<number>(15);
  const [doubleReminder, setDoubleReminder] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    setSubmitting(false);
    if (reminder) {
      setLeadMin(reminder.leadMin);
      setDoubleReminder(reminder.firstAtMs !== null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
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
    const mainAtMs = kyivTimeToMs(selectedDate, trip.enterLobbyMin) - leadMin * 60_000;
    const firstAtMs = doubleReminder ? mainAtMs - 5 * 60_000 : null;
    const nowMs = Date.now();

    return {
      mainAtMs,
      firstAtMs,
      mainInPast: mainAtMs <= nowMs + 15_000,
      firstInPast: firstAtMs !== null && firstAtMs <= nowMs + 15_000,
    };
  }, [trip, selectedDate, leadMin, doubleReminder]);

  const walkBefore = trip ? getEdgeWalks(trip).before : null;
  const boardStation = walkBefore?.toStation.name ?? fromName;
  const anchorText = trip?.clampedTo22Close
    ? 'до закриття входу'
    : walkBefore
      ? 'до початку переходу'
      : 'до посадки';

  const handleConfirm = async () => {
    if (!trip || !timing) return;
    if (timing.mainAtMs <= Date.now()) {
      setStatusMsg({ kind: 'err', text: ERROR_TEXT.in_past });
      return;
    }
    hapticImpact('medium');
    setSubmitting(true);
    setStatusMsg(null);

    const { mainAtMs } = timing;
    const firstAtMs = timing.firstInPast ? null : timing.firstAtMs;
    const res = await createReminder({
      fromName,
      toName,
      boardStation,
      boardTime: formatMin(trip.boardFirstTrainMin),
      arriveTime: formatMin(trip.exitSurfaceMin),
      lobbyCloses: Boolean(trip.clampedTo22Close),
      leadMin,
      firstAtMs,
      mainAtMs,
    });
    setSubmitting(false);

    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: ERROR_TEXT[res.error] });
      return;
    }
    onScheduled({ id: res.id, tripKey, leadMin, mainAtMs, firstAtMs });
    setStatusMsg({
      kind: 'ok',
      text: firstAtMs
        ? `Готово! Бот нагадає о ${formatKyivClock(firstAtMs)} та ${formatKyivClock(mainAtMs)}.`
        : `Готово! Бот надішле нагадування у чат о ${formatKyivClock(mainAtMs)}.`,
    });
    window.setTimeout(onClose, 1200);
  };

  const handleCancel = async () => {
    if (!reminder) return;
    hapticImpact('light');
    setSubmitting(true);
    setStatusMsg(null);
    const cancelled = await cancelReminder(reminder.id);
    setSubmitting(false);
    if (!cancelled) {
      setStatusMsg({ kind: 'err', text: ERROR_TEXT.unavailable });
      return;
    }
    onCancelled(reminder.id);
    onClose();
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
                <span>
                  Посадка на «{boardStation}» о {formatMin(trip.boardFirstTrainMin)}
                </span>
              </div>
              {trip.clampedTo22Close && (
                <div className="rem-route-sub">
                  <span>
                    Зайти у вестибюль до {formatMin(trip.enterLobbyMin)} — потім вхід зачинено
                  </span>
                </div>
              )}
            </div>

            {/* Lead time selector */}
            <div className="rem-lead-section">
              <div className="rem-section-label">За скільки {anchorText} нагадати?</div>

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
                  ariaLabel="Інтервал нагадування"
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
                        {formatKyivClock(timing.firstAtMs)}
                      </span>
                      <span className="rem-preview-desc">
                        Перше нагадування · час збиратися (+5 хв)
                      </span>
                    </div>
                  )}
                  <div className="rem-preview-line is-main">
                    <span className="rem-preview-time">{formatKyivClock(timing.mainAtMs)}</span>
                    <span className="rem-preview-desc">
                      Виходити на «{fromName}» (за {formatLeadLabel(leadMin)} {anchorText})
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
              <span>
                {submitting
                  ? 'Надсилаємо боту...'
                  : reminder
                    ? 'Змінити нагадування'
                    : 'Поставити нагадування'}
              </span>
            </button>

            {reminder && (
              <button
                type="button"
                className="rem-cancel-btn"
                disabled={submitting}
                onClick={handleCancel}
              >
                <BellOff size={15} />
                <span>Скасувати нагадування</span>
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
