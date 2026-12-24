import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hapticSelect } from '../lib/telegram';

interface IosTimeWheelProps {
  hour: number; // 0..23
  minute: number; // 0..59
  isOpen: boolean;
  onLiveChange: (hour: number, minute: number) => void;
  onCommit: (hour: number, minute: number) => void;
}

const ITEM_H = 44; // px per drum row (5 visible rows = 220px)
const HOUR_CYCLES = 5; // 5 * 24 = 120 rows, center cycle = 2
const MIN_CYCLES = 3; // 3 * 60 = 180 rows, center cycle = 1

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

interface WheelColumnProps {
  count: number; // 24 or 60
  cycles: number;
  value: number;
  isOpen: boolean;
  ariaLabel: string;
  onValueTick: (val: number) => void;
  onSettled: (val: number) => void;
}

function WheelColumn({
  count,
  cycles,
  value,
  isOpen,
  ariaLabel,
  onValueTick,
  onSettled,
}: WheelColumnProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef<boolean>(false);
  const lastValRef = useRef<number>(value);
  const centerCycle = Math.floor(cycles / 2);

  // Active row index in the full repeated list (for crisp visual highlight)
  const [activeIdx, setActiveIdx] = useState<number>(centerCycle * count + value);

  const items = useMemo(() => {
    const arr: number[] = [];
    for (let c = 0; c < cycles; c++) {
      for (let v = 0; v < count; v++) arr.push(v);
    }
    return arr;
  }, [count, cycles]);

  const jumpToCenterCycle = useCallback(
    (val: number, smooth: boolean) => {
      const el = scrollerRef.current;
      if (!el) return;
      const targetIdx = centerCycle * count + val;
      const targetTop = targetIdx * ITEM_H;
      if (Math.abs(el.scrollTop - targetTop) < 1) {
        setActiveIdx(targetIdx);
        return;
      }
      isProgrammaticRef.current = true;
      setActiveIdx(targetIdx);
      if (smooth) {
        el.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        el.scrollTop = targetTop;
      }
      window.setTimeout(
        () => {
          isProgrammaticRef.current = false;
        },
        smooth ? 340 : 60
      );
    },
    [centerCycle, count]
  );

  // Snap instantaneously to current value whenever drawer opens
  useEffect(() => {
    if (!isOpen) return;
    lastValRef.current = value;
    const raf = requestAnimationFrame(() => jumpToCenterCycle(value, false));
    return () => cancelAnimationFrame(raf);
  }, [isOpen, jumpToCenterCycle]);

  // Smoothly roll to externally updated value (e.g. "Зараз" button or switching mode)
  useEffect(() => {
    if (!isOpen) return;
    if (value !== lastValRef.current) {
      lastValRef.current = value;
      jumpToCenterCycle(value, true);
    }
  }, [value, isOpen, jumpToCenterCycle]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;

    const rawIdx = Math.round(el.scrollTop / ITEM_H);
    const clampedIdx = Math.max(0, Math.min(items.length - 1, rawIdx));
    const val = mod(clampedIdx, count);

    setActiveIdx(clampedIdx);

    if (val !== lastValRef.current) {
      lastValRef.current = val;
      if (!isProgrammaticRef.current) {
        hapticSelect();
        onValueTick(val);
      }
    }

    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      const currentEl = scrollerRef.current;
      if (!currentEl) return;
      const finalIdx = Math.max(
        0,
        Math.min(items.length - 1, Math.round(currentEl.scrollTop / ITEM_H))
      );
      const finalVal = mod(finalIdx, count);
      const cycle = Math.floor(finalIdx / count);

      // Silently recenter into the middle cycle when user scrolled near either end
      if (cycle !== centerCycle) {
        const recenteredIdx = centerCycle * count + finalVal;
        isProgrammaticRef.current = true;
        currentEl.scrollTop = recenteredIdx * ITEM_H;
        setActiveIdx(recenteredIdx);
        window.setTimeout(() => {
          isProgrammaticRef.current = false;
        }, 40);
      }

      lastValRef.current = finalVal;
      onSettled(finalVal);
    }, 130);
  };

  const handleTapRow = (idx: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const val = mod(idx, count);
    if (val !== lastValRef.current) {
      hapticSelect();
      lastValRef.current = val;
      onValueTick(val);
    }
    el.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' });
  };

  return (
    <div
      ref={scrollerRef}
      className="ios-wheel-col"
      role="listbox"
      aria-label={ariaLabel}
      onScroll={handleScroll}
    >
      {items.map((v, idx) => {
        const dist = Math.abs(idx - activeIdx);
        const cls =
          dist === 0
            ? 'ios-wheel-item is-center'
            : dist === 1
              ? 'ios-wheel-item is-near'
              : 'ios-wheel-item is-far';
        return (
          <button
            key={idx}
            type="button"
            tabIndex={dist === 0 ? 0 : -1}
            aria-selected={dist === 0}
            className={cls}
            onClick={() => handleTapRow(idx)}
          >
            {String(v).padStart(2, '0')}
          </button>
        );
      })}
    </div>
  );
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
      {/* Centered Liquid Glass selection band */}
      <div className="ios-wheel-band" aria-hidden="true" />

      <div className="ios-wheel-columns">
        <WheelColumn
          count={24}
          cycles={HOUR_CYCLES}
          value={hour}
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

        <WheelColumn
          count={60}
          cycles={MIN_CYCLES}
          value={minute}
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
