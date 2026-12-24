import { useEffect, useState } from 'react';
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

const ZOOM_STEPS = [1, 2.2, 3.6];

export function ShowcaseLightbox({ item, onClose }: ShowcaseLightboxProps) {
  const [zoomIdx, setZoomIdx] = useState<number>(0);

  useEffect(() => {
    setZoomIdx(0);
  }, [item]);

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

  const scale = ZOOM_STEPS[zoomIdx] ?? 1;

  return createPortal(
    <AnimatePresence>
      {item && (
        <motion.div
          key="sc-lightbox"
          className="sc-lb-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
          onClick={onClose}
        >
          <div className="sc-lb-bar" onClick={(e) => e.stopPropagation()}>
            <div className="sc-lb-title">{item.title}</div>
            <div className="sc-lb-actions">
              <button
                type="button"
                className="sc-lb-btn"
                onClick={() => {
                  hapticSelect();
                  setZoomIdx((i) => (i + 1) % ZOOM_STEPS.length);
                }}
                aria-label="Змінити масштаб"
              >
                {zoomIdx === ZOOM_STEPS.length - 1 ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                <span>{Math.round(scale * 100)}%</span>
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
            className="sc-lb-scroll"
            style={{ background: item.bg ?? '#0b0c10' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="sc-lb-canvas"
              style={{
                width: `${scale * 100}%`,
                minHeight: '100%',
              }}
              onDoubleClick={() => {
                hapticSelect();
                setZoomIdx((i) => (i + 1) % ZOOM_STEPS.length);
              }}
            >
              <img src={item.src} alt={item.title} className="sc-lb-img" />
            </div>
          </div>

          <div className="sc-lb-hint" onClick={(e) => e.stopPropagation()}>
            {scale > 1
              ? 'Проводьте пальцем для огляду деталей · натисніть масштаб, щоб скинути'
              : 'Натисніть 220% / 360%, щоб детально роздивитися схему'}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
