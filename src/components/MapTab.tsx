import { useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { hapticSelect } from '../lib/telegram';

export function MapTab() {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const adjustZoom = (delta: number) => {
    hapticSelect();
    setScale((prev) => Math.min(4, Math.max(1, Number((prev + delta).toFixed(2)))));
  };

  const resetView = () => {
    hapticSelect();
    setScale(1);
    setPos({ x: 0, y: 0 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        className="map-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img
          src={`${import.meta.env.BASE_URL}map-preview.png`}
          alt="Схема харківського метрополітену"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
            transformOrigin: 'center center',
            transition: dragRef.current ? 'none' : 'transform 0.15s ease-out',
            userSelect: 'none',
          }}
        />

        <div className="map-controls">
          <button type="button" className="icon-btn" onClick={() => adjustZoom(0.6)} aria-label="Наблизити">
            <ZoomIn size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => adjustZoom(-0.6)} aria-label="Віддалити">
            <ZoomOut size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={resetView} aria-label="Скинути масштаб">
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center' }}>
        Прев’ю схеми v7.3 · Після додавання SVG-схеми станції стануть клікабельними
      </div>
    </div>
  );
}
