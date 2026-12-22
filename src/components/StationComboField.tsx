import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CornerDownLeft, X } from 'lucide-react';
import type { MetroLine, Station } from '../types';
import { hapticImpact, hapticSelect } from '../lib/telegram';
import { searchStations } from '../lib/stationSearch';

const DRAWER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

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

  // Reset typing state when closed externally
  useEffect(() => {
    if (!isOpen) {
      setIsTyping(false);
      setQuery('');
    }
  }, [isOpen]);

  // Handle keyboard open/close: hide bottom dock, scroll station card to top, restore on close
  useEffect(() => {
    if (isOpen && isTyping) {
      if (savedScrollYRef.current === null) {
        savedScrollYRef.current = window.scrollY;
      }
      onKeyboardOpenChange?.(true);

      const focusAndScroll = () => {
        inputRef.current?.focus({ preventScroll: true });
        if (wrapRef.current) {
          const rect = wrapRef.current.getBoundingClientRect();
          const targetTop = Math.max(0, window.scrollY + rect.top - 12);
          window.scrollTo({ top: targetTop, behavior: 'smooth' });
        }
      };

      const raf = requestAnimationFrame(() => {
        focusAndScroll();
        // Re-align once mobile virtual keyboard finishes resizing viewport
        window.setTimeout(focusAndScroll, 240);
      });
      return () => cancelAnimationFrame(raf);
    } else if (savedScrollYRef.current !== null) {
      const prevY = savedScrollYRef.current;
      savedScrollYRef.current = null;
      onKeyboardOpenChange?.(false);
      requestAnimationFrame(() => {
        window.scrollTo({ top: prevY, behavior: 'smooth' });
      });
    }
  }, [isOpen, isTyping, onKeyboardOpenChange]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
      if (savedScrollYRef.current !== null) {
        onKeyboardOpenChange?.(false);
      }
    };
  }, [onKeyboardOpenChange]);

  // Close when clicking outside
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
      // 1st click: open list without keyboard
      hapticSelect();
      onOpenChange(true);
      setIsTyping(false);
      setQuery('');
    } else if (!isTyping) {
      // 2nd click: open keyboard search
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
    <motion.div
      ref={wrapRef}
      layout
      transition={{ duration: 0.24, ease: DRAWER_EASE }}
      className={`station-combo-card ${isOpen ? 'is-open' : ''}`}
    >
      <div
        role="button"
        tabIndex={0}
        className="station-combo-header"
        onClick={handleHeaderClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isTyping) handleHeaderClick();
        }}
      >
        <motion.span
          key={selectedLine ? `line-${selectedLine.number}` : 'empty'}
          initial={{ scale: 0.82, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.16, ease: DRAWER_EASE }}
          className={`line-badge ${selectedLine ? '' : 'empty'}`}
          style={selectedLine ? { backgroundColor: selectedLine.color } : undefined}
        >
          {selectedLine ? selectedLine.number : '•'}
        </motion.span>

        <div className="station-combo-meta">
          <span className="station-combo-label">{label}</span>

          {isOpen && isTyping ? (
            <form className="station-combo-input-row" onSubmit={handleSubmitSearch}>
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
                  // Delay slightly so clicking a station option in the list still registers cleanly
                  blurTimerRef.current = window.setTimeout(() => {
                    setIsTyping(false);
                  }, 160);
                }}
              />
              <AnimatePresence>
                {topMatch && (
                  <motion.span
                    key={topMatch.id}
                    initial={{ opacity: 0, scale: 0.88, x: 4 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.88 }}
                    transition={{ duration: 0.14 }}
                    className="autocomplete-pill"
                    title={topMatch.name}
                  >
                    → {topMatch.name}
                  </motion.span>
                )}
              </AnimatePresence>
            </form>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={isOpen ? 'tap-to-type' : selectedStation?.id ?? 'placeholder'}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: DRAWER_EASE }}
                className="station-combo-value"
                style={
                  isPlaceholderStyle
                    ? { color: 'var(--text-muted)', fontWeight: 500 }
                    : undefined
                }
              >
                {displayMainText}
              </motion.span>
            </AnimatePresence>
          )}
        </div>

        {/* Always show close/clear X button whenever open */}
        <AnimatePresence>
          {isOpen && (
            <motion.button
              key="close-btn"
              type="button"
              initial={{ opacity: 0, scale: 0.78 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.78 }}
              whileTap={{ scale: 0.88 }}
              transition={{ duration: 0.15 }}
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
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Seamless embedded list inside the SAME expanding card */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="dropdown"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: DRAWER_EASE }}
            style={{ overflow: 'hidden' }}
          >
            <div className="station-dropdown">
              {query.trim().length > 0 ? (
                matchedList.length > 0 ? (
                  <div>
                    {matchedList.map((st, idx) => {
                      const line = lineByStation.get(st.id);
                      const isTop = idx === 0;
                      return (
                        <motion.button
                          key={st.id}
                          type="button"
                          whileTap={{ scale: 0.985 }}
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
                          {isTop && (
                            <span
                              className="enter-badge"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                            >
                              <CornerDownLeft size={11} />
                              Enter
                            </span>
                          )}
                        </motion.button>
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
                        <motion.button
                          key={st.id}
                          type="button"
                          whileTap={{ scale: 0.985 }}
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
                        </motion.button>
                      ))}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
