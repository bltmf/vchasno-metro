import { useCallback, useEffect, useRef, useState } from 'react';
import { hapticSelect } from '../lib/telegram';

export interface KineticWheelColumnProps {
  /** Number of discrete values (0..count-1), or custom labels length */
  count: number;
  /** Value index (0..count-1) */
  value: number;
  /** Infinite wrap-around (true for hours/minutes, false for bounded lead-time) */
  loop?: boolean;
  /** Optional custom formatter for index -> display string */
  formatItem?: (index: number) => string;
  isOpen: boolean;
  ariaLabel: string;
  width?: number;
  onValueTick?: (val: number) => void;
  onSettled: (val: number) => void;
}

const ITEM_H = 44; // px per row (5 visible slots = 220px)
const VISIBLE_OFFSETS = [-3, -2, -1, 0, 1, 2, 3];

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function KineticWheelColumn({
  count,
  value,
  loop = true,
  formatItem,
  isOpen,
  ariaLabel,
  width = 92,
  onValueTick,
  onSettled,
}: KineticWheelColumnProps) {
  // Unwrapped continuous floating-point index position
  const posRef = useRef<number>(value);
  const [renderPos, setRenderPos] = useState<number>(value);

  const rafRef = useRef<number>(0);
  const lastIntRef = useRef<number>(value);
  const draggingRef = useRef<boolean>(false);
  const pointerIdRef = useRef<number | null>(null);
  const startYRef = useRef<number>(0);
  const lastYRef = useRef<number>(0);
  const movedDistRef = useRef<number>(0);
  const samplesRef = useRef<Array<{ y: number; t: number }>>([]);
  const wheelTimerRef = useRef<number | null>(null);

  const normalizeVal = useCallback(
    (idx: number) => (loop ? mod(idx, count) : clamp(idx, 0, count - 1)),
    [loop, count]
  );

  const cancelAnim = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const applyPos = useCallback(
    (nextPos: number, triggerHaptic: boolean) => {
      const bounded = loop ? nextPos : clamp(nextPos, -0.35, count - 1 + 0.35);
      posRef.current = bounded;
      setRenderPos(bounded);

      const snappedVal = normalizeVal(Math.round(bounded));
      if (snappedVal !== lastIntRef.current) {
        lastIntRef.current = snappedVal;
        if (triggerHaptic) {
          hapticSelect();
          onValueTick?.(snappedVal);
        }
      }
    },
    [loop, count, normalizeVal, onValueTick]
  );

  const animateToTarget = useCallback(
    (targetPos: number, durationMs: number, emitSettled: boolean, triggerTicks: boolean) => {
      cancelAnim();
      const clampedTarget = loop ? targetPos : clamp(targetPos, 0, count - 1);
      const startPos = posRef.current;
      const dist = clampedTarget - startPos;
      if (Math.abs(dist) < 0.002) {
        applyPos(clampedTarget, false);
        const finalVal = normalizeVal(Math.round(clampedTarget));
        lastIntRef.current = finalVal;
        if (emitSettled) onSettled(finalVal);
        return;
      }

      const t0 = performance.now();
      const dur = Math.max(140, durationMs);

      // Quartic ease-out closely mirrors Telegram's crisp high-inertia deceleration curve
      const tick = (now: number) => {
        const p = clamp((now - t0) / dur, 0, 1);
        const eased = 1 - Math.pow(1 - p, 4);
        applyPos(startPos + dist * eased, triggerTicks);

        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = 0;
          const finalVal = normalizeVal(Math.round(clampedTarget));
          // Rebase unwrapped pos cleanly to [0..count-1] when stopped
          posRef.current = finalVal;
          lastIntRef.current = finalVal;
          setRenderPos(finalVal);
          if (emitSettled) onSettled(finalVal);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [cancelAnim, loop, count, applyPos, normalizeVal, onSettled]
  );

  // Instant snap when opened
  useEffect(() => {
    if (!isOpen) return;
    cancelAnim();
    posRef.current = value;
    lastIntRef.current = value;
    setRenderPos(value);
  }, [isOpen, cancelAnim]);

  // Smooth roll when value changes externally (e.g. "Зараз" button or quick preset chip)
  useEffect(() => {
    if (!isOpen || draggingRef.current) return;
    const currentMod = normalizeVal(Math.round(posRef.current));
    if (value === currentMod) return;

    let delta = value - currentMod;
    if (loop) {
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;
    }
    animateToTarget(posRef.current + delta, Math.min(480, 220 + Math.abs(delta) * 18), false, false);
  }, [value, isOpen, loop, count, normalizeVal, animateToTarget]);

  useEffect(() => {
    return () => {
      cancelAnim();
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    };
  }, [cancelAnim]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    cancelAnim();
    draggingRef.current = true;
    pointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    lastYRef.current = e.clientY;
    movedDistRef.current = 0;
    samplesRef.current = [{ y: e.clientY, t: performance.now() }];
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
    const now = performance.now();
    const dy = e.clientY - lastYRef.current;
    lastYRef.current = e.clientY;
    movedDistRef.current += Math.abs(dy);

    // 1:1 finger tracking (dragging down decreases index, dragging up increases index)
    applyPos(posRef.current - dy / ITEM_H, true);

    const samples = samplesRef.current;
    samples.push({ y: e.clientY, t: now });
    // Retain recent 95ms velocity window
    while (samples.length > 2 && now - samples[0].t > 95) {
      samples.shift();
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
    draggingRef.current = false;
    pointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    // Tap on a visible upper/lower row -> smoothly glide directly to it
    if (movedDistRef.current < 6) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = e.clientY - (rect.top + rect.height / 2);
      const offsetRows = Math.round(relY / ITEM_H);
      if (offsetRows !== 0 && Math.abs(offsetRows) <= 2) {
        const target = Math.round(posRef.current) + offsetRows;
        animateToTarget(target, 260, true, true);
      } else {
        animateToTarget(Math.round(posRef.current), 180, true, false);
      }
      return;
    }

    // High-inertia Telegram-style fling projection
    const samples = samplesRef.current;
    let velItemsPerMs = 0;
    if (samples.length >= 2) {
      const oldest = samples[0];
      const newest = samples[samples.length - 1];
      const dt = Math.max(8, newest.t - oldest.t);
      const dy = newest.y - oldest.y;
      velItemsPerMs = -(dy / ITEM_H) / dt; // items per ms
    }

    const absVel = Math.abs(velItemsPerMs);
    if (absVel < 0.004) {
      animateToTarget(Math.round(posRef.current), 200, true, true);
      return;
    }

    // Generous Telegram-like momentum: quick flick smoothly coasts 15-35 slots with crisp ticks
    const inertiaFactor = absVel > 0.03 ? 460 : 340;
    const rawThrow = velItemsPerMs * inertiaFactor;
    const clampedThrow = clamp(rawThrow, -36, 36);
    const target = Math.round(posRef.current + clampedThrow);
    const travel = Math.abs(target - posRef.current);
    const duration = clamp(320 + travel * 38, 320, 1250);

    animateToTarget(target, duration, true, true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY > 0 ? 1 : -1;
    const next = Math.round(posRef.current) + step;
    animateToTarget(next, 180, false, true);
    if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = window.setTimeout(() => {
      onSettled(normalizeVal(Math.round(posRef.current)));
    }, 180);
  };

  const centerFloor = Math.round(renderPos);
  const labelFor = (idx: number) =>
    formatItem ? formatItem(idx) : String(idx).padStart(2, '0');

  return (
    <div
      className="tg-wheel-col"
      style={{ width }}
      role="listbox"
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onWheel={handleWheel}
    >
      {VISIBLE_OFFSETS.map((off) => {
        const rawIdx = centerFloor + off;
        if (!loop && (rawIdx < 0 || rawIdx >= count)) return null;
        const val = normalizeVal(rawIdx);
        const delta = rawIdx - renderPos; // fractional distance from center
        const absD = Math.abs(delta);
        const opacity =
          absD >= 2.6 ? 0 : Math.pow(Math.max(0, 1 - absD / 2.65), 1.35);
        const scale = clamp(1 - absD * 0.135, 0.66, 1);
        const translateY = delta * ITEM_H;

        return (
          <div
            key={rawIdx}
            className="tg-wheel-item"
            style={{
              opacity,
              transform: `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`,
            }}
          >
            {labelFor(val)}
          </div>
        );
      })}
    </div>
  );
}

interface IosTimeWheelProps {
  hour: number; // 0..23
  minute: number; // 0..59
  isOpen: boolean;
  onLiveChange: (hour: number, minute: number) => void;
  onCommit: (hour: number, minute: number) => void;
}

export function IosTimeWheel({
  hour,
  minute,
  isOpen,
  onLiveChange,
  onCommit,
}: IosTimeWheelProps) {
  const curHourRef = useRef(hour);
  const curMinRef = useRef(minute);

  useEffect(() => {
    curHourRef.current = hour;
    curMinRef.current = minute;
  }, [hour, minute]);

  return (
    <div className="ios-wheel-stage">
      <div className="ios-wheel-band" aria-hidden="true" />
      <div className="ios-wheel-columns">
        <KineticWheelColumn
          count={24}
          value={hour}
          loop
          isOpen={isOpen}
          ariaLabel="Години"
          onValueTick={(h) => {
            curHourRef.current = h;
            onLiveChange(h, curMinRef.current);
          }}
          onSettled={(h) => {
            curHourRef.current = h;
            onCommit(h, curMinRef.current);
          }}
        />

        <span className="ios-wheel-colon" aria-hidden="true">
          :
        </span>

        <KineticWheelColumn
          count={60}
          value={minute}
          loop
          isOpen={isOpen}
          ariaLabel="Хвилини"
          onValueTick={(m) => {
            curMinRef.current = m;
            onLiveChange(curHourRef.current, m);
          }}
          onSettled={(m) => {
            curMinRef.current = m;
            onCommit(curHourRef.current, m);
          }}
        />
      </div>
    </div>
  );
}
