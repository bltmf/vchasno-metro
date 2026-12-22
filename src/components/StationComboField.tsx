import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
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
}

export function StationComboField({
  label,
  placeholder,
  lines,
  selectedId,
  isOpen,
  onOpenChange,
  onSelect,
}: StationComboFieldProps) {
  const [isTyping, setIsTyping] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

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

  // Focus input on 2nd click (typing mode)
  useEffect(() => {
    if (isOpen && isTyping) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen, isTyping]);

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
      // 1st click: open dropdown list WITHOUT popping up mobile keyboard
      hapticSelect();
      onOpenChange(true);
      setIsTyping(false);
      setQuery('');
    } else if (!isTyping) {
      // 2nd click: activate keyboard search mode!
      hapticSelect();
      setIsTyping(true);
      setQuery('');
    }
  };

  const handleSelectStation = (stationId: string) => {
    hapticImpact('light');
    onSelect(stationId);
    onOpenChange(false);
    setIsTyping(false);
    setQuery('');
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

  return (
    <div ref={wrapRef} className="station-combo-wrap">
      <div
        role="button"
        tabIndex={0}
        className={`station-combo-trigger ${isOpen ? 'is-open' : ''}`}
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
            <form className="station-combo-input-row" onSubmit={handleSubmitSearch}>
              <input
                ref={inputRef}
                type="text"
                className="station-combo-input"
                placeholder="Введіть частину назви..."
                value={query}
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setQuery(e.target.value)}
              />
              {topMatch && (
                <span className="autocomplete-pill" title={topMatch.name}>
                  → {topMatch.name}
                </span>
              )}
            </form>
          ) : (
            <>
              <span
                className="station-combo-value"
                style={!selectedStation ? { color: 'var(--text-muted)', fontWeight: 500 } : undefined}
              >
                {selectedStation ? selectedStation.name : placeholder}
              </span>
              {isOpen && (
                <span className="station-combo-hint">Торкніться ще раз, щоб ввести вручну</span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right contextual button: search trigger when open, clear when typing */}
      {isOpen && (
        <button
          type="button"
          className="station-search-btn"
          aria-label={isTyping ? 'Очистити пошук' : 'Пошук станції'}
          onClick={(e) => {
            e.stopPropagation();
            hapticSelect();
            if (isTyping && query) {
              setQuery('');
              inputRef.current?.focus();
            } else if (isTyping) {
              onOpenChange(false);
            } else {
              setIsTyping(true);
            }
          }}
        >
          {isTyping ? <X size={15} /> : <Search size={15} />}
        </button>
      )}

      {/* Dropdown list */}
      {isOpen && (
        <div className="station-dropdown">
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
                      {isTop && (
                        <span className="enter-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <CornerDownLeft size={11} />
                          Enter
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div style={{ padding: '12px 10px', fontSize: 13.5, color: 'var(--text-muted)', textAlign: 'center' }}>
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
      )}
    </div>
  );
}
