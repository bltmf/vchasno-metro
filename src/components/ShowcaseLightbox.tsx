import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { hapticSelect } from '../lib/telegram';

export interface LightboxItem {
  src: string;
  title: string;
  bg?: string;
}

interface ShowcaseLightboxProps {
  item: LightboxItem | null;
  onClose: () => void;
}

interface TransformState {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const SOFT_MIN_SCALE = 0.85;
const SOFT_MAX_SCALE = 6.6;
const DOUBLE_TAP_SCALE = 2.8;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getTouchDist(t1: Touch, t2: Touch): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchMid(t1: Touch, t2: Touch): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

export function ShowcaseLightbox({ item, onClose }: ShowcaseLightboxProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);

  const tfRef = useRef<TransformState>({ scale: 1, x: 0, y: 0 });
  const [isZoomed, setIsZoomed] = useState(false);

  const computeBounds = useCallback((scale: number) => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return { maxX: 0, maxY: 0 };

    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const baseW = img.offsetWidth;
    const baseH = img.offsetHeight;

    const maxX = Math.max(0, (baseW * scale - stageW) / 2);
    const maxY = Math.max(0, (baseH * scale - stageH) / 2);
    return { maxX, maxY };
  }, []);

  const applyTransform = useCallback(
    (next: TransformState, animate = false, clampStrict = true) => {
      const s = clampStrict
        ? clamp(next.scale, MIN_SCALE, MAX_SCALE)
        : clamp(next.scale, SOFT_MIN_SCALE, SOFT_MAX_SCALE);

      const { maxX, maxY } = computeBounds(Math.max(s, MIN_SCALE));
      const x = clampStrict ? clamp(next.x, -maxX, maxX) : clamp(next.x, -maxX - 48, maxX + 48);
      const y = clampStrict ? clamp(next.y, -maxY, maxY) : clamp(next.y, -maxY - 48, maxY + 48);

      tfRef.current = { scale: s, x, y };

      const el = contentRef.current;
      if (el) {
        el.style.transition = animate
          ? 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none';
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
      }

      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(Math.max(s, MIN_SCALE) * 100)}%`;
      }

      const zoomedNow = s > 1.04;
      setIsZoomed((prev) => (prev === zoomedNow ? prev : zoomedNow));
    },
    [computeBounds]
  );

  const zoomAroundClientPoint = useCallback(
    (targetScale: number, clientX: number, clientY: number, animate = true) => {
      const stage = stageRef.current;
      if (!stage) {
        applyTransform({ scale: targetScale, x: 0, y: 0 }, animate, true);
        return;
      }

      const clampedScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      if (clampedScale <= 1.01) {
        applyTransform({ scale: 1, x: 0, y: 0 }, animate, true);
        return;
      }

      const rect = stage.getBoundingClientRect();
      const px = clientX - (rect.left + rect.width / 2);
      const py = clientY - (rect.top + rect.height / 2);

      const cur = tfRef.current;
      const ratio = clampedScale / cur.scale;
      const nextX = px - (px - cur.x) * ratio;
      const nextY = py - (py - cur.y) * ratio;

      applyTransform({ scale: clampedScale, x: nextX, y: nextY }, animate, true);
    },
    [applyTransform]
  );

  // Reset transform when opening a new item
  useEffect(() => {
    tfRef.current = { scale: 1, x: 0, y: 0 };
    setIsZoomed(false);
    if (contentRef.current) {
      contentRef.current.style.transition = 'none';
      contentRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = '100%';
    }
  }, [item]);

  // Body scroll lock & Escape key
  useEffect(() => {
    if (!item) return;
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
  }, [item, onClose]);

  // Native non-passive touch, mouse drag & wheel gesture engine
  useEffect(() => {
    if (!item) return;
    const stage = stageRef.current;
    if (!stage) return;

    let mode: 'idle' | 'pan' | 'pinch' = 'idle';

    // Single-finger pan state
    let panStartX = 0;
    let panStartY = 0;
    let panOriginX = 0;
    let panOriginY = 0;
    let singleMoved = false;
    let singleStartTime = 0;

    // Pinch state
    let pinchStartDist = 1;
    let pinchStartMidX = 0;
    let pinchStartMidY = 0;
    let pinchStartScale = 1;
    let pinchStartX = 0;
    let pinchStartY = 0;
    let pinchOccurred = false;

    // Double-tap tracker
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    // Mouse drag state (desktop)
    let mouseDown = false;
    let mouseStartX = 0;
    let mouseStartY = 0;
    let mouseOriginX = 0;
    let mouseOriginY = 0;

    const toStageCenterOffset = (clientX: number, clientY: number) => {
      const rect = stage.getBoundingClientRect();
      return {
        x: clientX - (rect.left + rect.width / 2),
        y: clientY - (rect.top + rect.height / 2),
      };
    };

    const startPinch = (t1: Touch, t2: Touch) => {
      mode = 'pinch';
      pinchOccurred = true;
      pinchStartDist = Math.max(12, getTouchDist(t1, t2));
      const mid = getTouchMid(t1, t2);
      const rel = toStageCenterOffset(mid.x, mid.y);
      pinchStartMidX = rel.x;
      pinchStartMidY = rel.y;
      pinchStartScale = tfRef.current.scale;
      pinchStartX = tfRef.current.x;
      pinchStartY = tfRef.current.y;
    };

    const startPan = (t: Touch) => {
      mode = 'pan';
      panStartX = t.clientX;
      panStartY = t.clientY;
      panOriginX = tfRef.current.x;
      panOriginY = tfRef.current.y;
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length >= 2) {
        startPinch(e.touches[0], e.touches[1]);
      } else if (e.touches.length === 1) {
        pinchOccurred = false;
        singleMoved = false;
        singleStartTime = Date.now();
        startPan(e.touches[0]);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();

      if (e.touches.length >= 2) {
        if (mode !== 'pinch') {
          startPinch(e.touches[0], e.touches[1]);
          return;
        }
        const dist = Math.max(12, getTouchDist(e.touches[0], e.touches[1]));
        const mid = getTouchMid(e.touches[0], e.touches[1]);
        const rel = toStageCenterOffset(mid.x, mid.y);

        const rawScale = pinchStartScale * (dist / pinchStartDist);
        const clampedScale = clamp(rawScale, SOFT_MIN_SCALE, SOFT_MAX_SCALE);
        const ratio = clampedScale / pinchStartScale;

        const nextX = rel.x - (pinchStartMidX - pinchStartX) * ratio;
        const nextY = rel.y - (pinchStartMidY - pinchStartY) * ratio;

        applyTransform({ scale: clampedScale, x: nextX, y: nextY }, false, false);
      } else if (e.touches.length === 1 && mode === 'pan') {
        const t = e.touches[0];
        const dx = t.clientX - panStartX;
        const dy = t.clientY - panStartY;

        if (Math.hypot(dx, dy) > 8) {
          singleMoved = true;
        }

        if (tfRef.current.scale > 1.01) {
          applyTransform(
            {
              scale: tfRef.current.scale,
              x: panOriginX + dx,
              y: panOriginY + dy,
            },
            false,
            true
          );
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.preventDefault();

      // Seamless 2-finger -> 1-finger transition without jump
      if (e.touches.length === 1) {
        const cur = tfRef.current;
        if (cur.scale < MIN_SCALE || cur.scale > MAX_SCALE) {
          applyTransform(
            {
              scale: clamp(cur.scale, MIN_SCALE, MAX_SCALE),
              x: cur.x,
              y: cur.y,
            },
            false,
            true
          );
        }
        startPan(e.touches[0]);
        singleMoved = true; // Prevent accidental double-tap after pinch release
        return;
      }

      if (e.touches.length === 0) {
        const wasSingleTap =
          mode === 'pan' &&
          !pinchOccurred &&
          !singleMoved &&
          Date.now() - singleStartTime < 280 &&
          e.changedTouches.length > 0;

        mode = 'idle';

        // Snap rubber-band bounds smoothly back into [MIN_SCALE, MAX_SCALE]
        const cur = tfRef.current;
        const { maxX, maxY } = computeBounds(clamp(cur.scale, MIN_SCALE, MAX_SCALE));
        const needsSnap =
          cur.scale < MIN_SCALE ||
          cur.scale > MAX_SCALE ||
          Math.abs(cur.x) > maxX + 0.5 ||
          Math.abs(cur.y) > maxY + 0.5;

        if (needsSnap) {
          const targetS = clamp(cur.scale, MIN_SCALE, MAX_SCALE);
          applyTransform(
            {
              scale: targetS,
              x: targetS <= 1.01 ? 0 : cur.x,
              y: targetS <= 1.01 ? 0 : cur.y,
            },
            true,
            true
          );
          return;
        }

        if (wasSingleTap) {
          const t = e.changedTouches[0];
          const now = Date.now();
          if (
            now - lastTapTime < 300 &&
            Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 42
          ) {
            lastTapTime = 0;
            hapticSelect();
            if (tfRef.current.scale > 1.08) {
              applyTransform({ scale: 1, x: 0, y: 0 }, true, true);
            } else {
              zoomAroundClientPoint(DOUBLE_TAP_SCALE, t.clientX, t.clientY, true);
            }
          } else {
            lastTapTime = now;
            lastTapX = t.clientX;
            lastTapY = t.clientY;
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextScale = clamp(tfRef.current.scale * factor, MIN_SCALE, MAX_SCALE);
      zoomAroundClientPoint(nextScale, e.clientX, e.clientY, false);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || tfRef.current.scale <= 1.01) return;
      e.preventDefault();
      mouseDown = true;
      mouseStartX = e.clientX;
      mouseStartY = e.clientY;
      mouseOriginX = tfRef.current.x;
      mouseOriginY = tfRef.current.y;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDown) return;
      applyTransform(
        {
          scale: tfRef.current.scale,
          x: mouseOriginX + (e.clientX - mouseStartX),
          y: mouseOriginY + (e.clientY - mouseStartY),
        },
        false,
        true
      );
    };

    const onMouseUp = () => {
      mouseDown = false;
    };

    const onDblClick = (e: MouseEvent) => {
      hapticSelect();
      if (tfRef.current.scale > 1.08) {
        applyTransform({ scale: 1, x: 0, y: 0 }, true, true);
      } else {
        zoomAroundClientPoint(DOUBLE_TAP_SCALE, e.clientX, e.clientY, true);
      }
    };

    const onResize = () => {
      applyTransform(tfRef.current, false, true);
    };

    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: false });
    stage.addEventListener('touchcancel', onTouchEnd, { passive: false });
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('mousedown', onMouseDown);
    stage.addEventListener('dblclick', onDblClick);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('resize', onResize);

    return () => {
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('mousedown', onMouseDown);
      stage.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('resize', onResize);
    };
  }, [item, applyTransform, computeBounds, zoomAroundClientPoint]);

  const handleToggleZoom = () => {
    hapticSelect();
    if (tfRef.current.scale > 1.08) {
      applyTransform({ scale: 1, x: 0, y: 0 }, true, true);
    } else {
      applyTransform({ scale: DOUBLE_TAP_SCALE, x: 0, y: 0 }, true, true);
    }
  };

  return createPortal(
    <AnimatePresence>
      {item && (
        <motion.div
          key="sc-lightbox"
          className="sc-lb-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
        >
          <div className="sc-lb-bar">
            <div className="sc-lb-title">{item.title}</div>
            <div className="sc-lb-actions">
              <button
                type="button"
                className="sc-lb-btn"
                onClick={handleToggleZoom}
                aria-label={isZoomed ? 'Скинути масштаб' : 'Наблизити'}
              >
                {isZoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                <span ref={zoomLabelRef}>100%</span>
              </button>
              <button
                type="button"
                className="sc-lb-close"
                onClick={() => {
                  hapticSelect();
                  onClose();
                }}
                aria-label="Закрити"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div
            ref={stageRef}
            className={`sc-lb-stage ${isZoomed ? 'is-zoomed' : ''}`}
            style={{ background: item.bg ?? '#0b0c10' }}
          >
            <div ref={contentRef} className="sc-lb-transform">
              <img
                ref={imgRef}
                src={item.src}
                alt={item.title}
                className="sc-lb-img"
                draggable={false}
              />
            </div>
          </div>

          <div className="sc-lb-hint">
            {isZoomed
              ? 'Перетягуйте пальцем · зведіть двома пальцями або подвійний тап — скинути'
              : 'Розводьте двома пальцями для вільного зуму · подвійний тап — наблизити'}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
