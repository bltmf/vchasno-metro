import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { MetroLine, Station } from '../types';
import { hapticImpact, hapticSelect } from '../lib/telegram';
import { searchStations } from '../lib/stationSearch';

const LINE_COLORS: Record<number, string> = {
  1: '#D32C33',
  2: '#0D79AF',
  3: '#00914D',
};

interface StationComboFieldProps {
  label: string;
  placeholder: string;
  lines: MetroLine[];
  selectedId: string | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (stationId: string) => void;
  onKeyboardOpenChange?: (open: boolean) => void;
}

export function StationComboField({
  label,
  placeholder,
  lines,
  selectedId,
  isOpen,
  onOpenChange,
  onSelect,
  onKeyboardOpenChange,
}: StationComboFieldProps) {
  const [isTyping, setIsTyping] = useState(false);
  const [query, setQuery] = useState('');
  const [listMaxHeight, setListMaxHeight] = useState<number | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const savedScrollYRef = useRef<number | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  const { allStations, stationById, lineByStation } = useMemo(() => {
    const all: Station[] = [];
    const sMap = new Map<string, Station>();
    const lMap = new Map<string, MetroLine>();
    for (const l of lines) {
      const colored = { ...l, color: LINE_COLORS[l.number] || l.color };
      for (const s of colored.stations) {
        all.push(s);
        sMap.set(s.id, s);
        lMap.set(s.id, colored);
      }
    }
    return { allStations: all, stationById: sMap, lineByStation: lMap };
  }, [lines]);

  useEffect(() => {
    if (!isOpen) {
      setIsTyping(false);
      setQuery('');
      setListMaxHeight(null);
    }
  }, [isOpen]);

  // Handle keyboard open/close: scroll card to top, stretch dropdown down to keyboard edge, hide dock
  useEffect(() => {
    if (isOpen && isTyping) {
      if (savedScrollYRef.current === null) {
        savedScrollYRef.current = window.scrollY;
      }
      onKeyboardOpenChange?.(true);

      const alignToViewport = () => {
        const vv = window.visualViewport;
        const visibleHeight = vv ? vv.height : window.innerHeight;
        // 12px top margin + ~64px card header + 16px breathing room above keyboard
        const availableForList = Math.max(180, Math.floor(visibleHeight - 92));
        setListMaxHeight(availableForList);

        if (wrapRef.current) {
          const rect = wrapRef.current.getBoundingClientRect();
          const targetTop = Math.max(0, window.scrollY + rect.top - 12);
          window.scrollTo({ top: targetTop, behavior: 'smooth' });
        }
      };

      const raf = requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
        alignToViewport();
      });
      const t1 = window.setTimeout(alignToViewport, 220);
      const t2 = window.setTimeout(alignToViewport, 420);

      const vv = window.visualViewport;
      vv?.addEventListener('resize', alignToViewport);

      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        vv?.removeEventListener('resize', alignToViewport);
      };
    } else if (savedScrollYRef.current !== null) {
      const prevY = savedScrollYRef.current;
      savedScrollYRef.current = null;
      setListMaxHeight(null);
      onKeyboardOpenChange?.(false);
      requestAnimationFrame(() => {
        window.scrollTo({ top: prevY, behavior: 'smooth' });
      });
    }
  }, [isOpen, isTyping, onKeyboardOpenChange]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
      if (savedScrollYRef.current !== null) {
        onKeyboardOpenChange?.(false);
      }
    };
  }, [onKeyboardOpenChange]);

  useEffect(() => {
    if (!isOpen) return;
    const onDocPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [isOpen, onOpenChange]);

  const matchedList = useMemo(() => searchStations(allStations, query), [allStations, query]);
  const topMatch = query.trim().length > 0 ? matchedList[0] ?? null : null;

  const selectedStation = selectedId ? stationById.get(selectedId) ?? null : null;
  const selectedLine = selectedId ? lineByStation.get(selectedId) ?? null : null;

  const handleHeaderClick = () => {
    if (!isOpen) {
      hapticSelect();
      onOpenChange(true);
      setIsTyping(false);
      setQuery('');
    } else if (!isTyping) {
      hapticSelect();
      setIsTyping(true);
      setQuery('');
    }
  };

  const handleSelectStation = (stationId: string) => {
    if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
    hapticImpact('light');
    onSelect(stationId);
    setIsTyping(false);
    setQuery('');
    onOpenChange(false);
    inputRef.current?.blur();
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (topMatch) {
      handleSelectStation(topMatch.id);
    } else if (matchedList.length > 0) {
      handleSelectStation(matchedList[0].id);
    }
  };

  const displayMainText = isOpen
    ? 'Натисніть для вводу'
    : selectedStation
      ? selectedStation.name
      : placeholder;

  const isPlaceholderStyle = isOpen || !selectedStation;

  return (
    <div ref={wrapRef} className={`station-combo-card ${isOpen ? 'is-open' : ''}`}>
      <div
        role="button"
        tabIndex={0}
        className="station-combo-header"
        onClick={handleHeaderClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isTyping) handleHeaderClick();
        }}
      >
        <span
          className={`line-badge ${selectedLine ? '' : 'empty'}`}
          style={selectedLine ? { backgroundColor: selectedLine.color } : undefined}
        >
          {selectedLine ? selectedLine.number : '•'}
        </span>

        <div className="station-combo-meta">
          <span className="station-combo-label">{label}</span>

          {isOpen && isTyping ? (
            <form style={{ width: '100%' }} onSubmit={handleSubmitSearch}>
              <input
                ref={inputRef}
                type="text"
                className="station-combo-input"
                placeholder="Почніть вводити"
                value={query}
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => {
                  blurTimerRef.current = window.setTimeout(() => {
                    setIsTyping(false);
                  }, 160);
                }}
              />
            </form>
          ) : (
            <span
              className="station-combo-value"
              style={
                isPlaceholderStyle ? { color: 'var(--text-muted)', fontWeight: 500 } : undefined
              }
            >
              {displayMainText}
            </span>
          )}
        </div>

        {isOpen && (
          <button
            type="button"
            className="station-search-btn"
            aria-label={isTyping && query ? 'Очистити пошук' : 'Закрити список'}
            onPointerDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              hapticSelect();
              if (isTyping && query) {
                setQuery('');
                inputRef.current?.focus({ preventScroll: true });
              } else {
                setIsTyping(false);
                setQuery('');
                onOpenChange(false);
                inputRef.current?.blur();
              }
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Smooth GPU CSS grid-row dropdown */}
      <div className={`collapse-grid ${isOpen ? 'open' : ''}`}>
        <div className="collapse-grid-inner">
          <div
            className="station-dropdown"
            style={listMaxHeight ? { maxHeight: `${listMaxHeight}px` } : undefined}
          >
            {query.trim().length > 0 ? (
              matchedList.length > 0 ? (
                <div>
                  {matchedList.map((st, idx) => {
                    const line = lineByStation.get(st.id);
                    const isTop = idx === 0;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        className={`station-option ${isTop ? 'top-match' : ''}`}
                        onClick={() => handleSelectStation(st.id)}
                      >
                        <span className="station-option-left">
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              backgroundColor: line?.color ?? '#0D79AF',
                              flexShrink: 0,
                            }}
                          />
                          <span>{st.name}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  style={{
                    padding: '12px 10px',
                    fontSize: 13.5,
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                  }}
                >
                  Станцію не знайдено
                </div>
              )
            ) : (
              lines.map((line) => {
                const color = LINE_COLORS[line.number] || line.color;
                return (
                  <div key={line.id}>
                    <div className="line-group-title" style={{ color }}>
                      {line.number}. {line.name}
                    </div>
                    {line.stations.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`station-option ${selectedId === st.id ? 'selected' : ''}`}
                        onClick={() => handleSelectStation(st.id)}
                      >
                        <span className="station-option-left">
                          <span
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: '50%',
                              backgroundColor: color,
                              flexShrink: 0,
                            }}
                          />
                          <span>{st.name}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
