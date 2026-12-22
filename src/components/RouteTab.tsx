import { useMemo, useState } from 'react';
import { ArrowUpDown, Bookmark, Share2, Sparkles, Star, X } from 'lucide-react';
import type { DayType, MetroLine, ScheduleData, Station, TimeMode } from '../types';
import { calculateTrips, formatMin } from '../lib/router';
import { getTg, hapticImpact, hapticSelect } from '../lib/telegram';

interface SavedRoute {
  from: string;
  to: string;
}

interface RouteTabProps {
  data: ScheduleData;
  dayType: DayType;
  savedRoutes: SavedRoute[];
  onToggleSaveRoute: (from: string, to: string) => void;
}

const LINE_COLORS: Record<number, string> = {
  1: '#D32C33',
  2: '#0D79AF',
  3: '#00914D',
};

function currentHHMMPlus(minutesToAdd: number): string {
  const d = new Date(Date.now() + minutesToAdd * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function RouteTab({ data, dayType, savedRoutes, onToggleSaveRoute }: RouteTabProps) {
  const [fromId, setFromId] = useState<string>('kholodna-hora');
  const [toId, setToId] = useState<string>('naukova');
  const [timeMode, setTimeMode] = useState<TimeMode>('arriveBy');
  const [targetTime, setTargetTime] = useState<string>('09:00');
  const [bufferMin, setBufferMin] = useState<number>(3);
  const [selectedOffset, setSelectedOffset] = useState<number | null>(null);

  const [pickerTarget, setPickerTarget] = useState<'from' | 'to' | null>(null);
  const [search, setSearch] = useState('');

  const { stationMap, lineByStation } = useMemo(() => {
    const sMap = new Map<string, Station>();
    const lMap = new Map<string, MetroLine>();
    for (const l of data.lines) {
      const coloredLine = { ...l, color: LINE_COLORS[l.number] || l.color };
      for (const s of coloredLine.stations) {
        sMap.set(s.id, s);
        lMap.set(s.id, coloredLine);
      }
    }
    return { stationMap: sMap, lineByStation: lMap };
  }, [data]);

  const calc = useMemo(
    () => calculateTrips(data, dayType, fromId, toId, timeMode, targetTime, bufferMin),
    [data, dayType, fromId, toId, timeMode, targetTime, bufferMin]
  );

  const activeIdx =
    calc && selectedOffset !== null && calc.alternatives[selectedOffset]
      ? selectedOffset
      : calc?.recommendedIndex ?? 0;

  const activeTrip = calc?.alternatives[activeIdx] ?? null;

  const isSaved = savedRoutes.some((r) => r.from === fromId && r.to === toId);

  const handleSwap = () => {
    hapticImpact('light');
    setFromId(toId);
    setToId(fromId);
    setSelectedOffset(null);
  };

  const handleShare = () => {
    if (!activeTrip) return;
    hapticImpact('medium');
    const fromName = stationMap.get(fromId)?.name ?? '';
    const toName = stationMap.get(toId)?.name ?? '';
    const text = `Вчасно · Метро Харків\n${fromName} → ${toName}\nВихід у метро: ${formatMin(activeTrip.enterLobbyMin)} · Поїзд: ${formatMin(activeTrip.boardFirstTrainMin)} · На місці: ${formatMin(activeTrip.exitSurfaceMin)}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent('https://t.me/vchasno_khmetro_bot')}&text=${encodeURIComponent(text)}`;
    const tg = getTg();
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank');
    }
  };

  const fromSt = stationMap.get(fromId);
  const toSt = stationMap.get(toId);
  const fromLine = lineByStation.get(fromId);
  const toLine = lineByStation.get(toId);

  return (
    <>
      <div className="card">
        <div className="stations-box">
          <button
            type="button"
            className="station-field"
            onClick={() => {
              hapticSelect();
              setSearch('');
              setPickerTarget('from');
            }}
          >
            <span
              className="line-badge"
              style={{ backgroundColor: fromLine?.color ?? '#0D79AF' }}
            >
              {fromLine?.number ?? 1}
            </span>
            <span className="station-field-meta">
              <span className="station-field-label">Звідки</span>
              <span className="station-field-value">{fromSt?.name ?? 'Оберіть станцію'}</span>
            </span>
          </button>

          <button
            type="button"
            className="station-field"
            onClick={() => {
              hapticSelect();
              setSearch('');
              setPickerTarget('to');
            }}
          >
            <span
              className="line-badge"
              style={{ backgroundColor: toLine?.color ?? '#00914D' }}
            >
              {toLine?.number ?? 3}
            </span>
            <span className="station-field-meta">
              <span className="station-field-label">Куди</span>
              <span className="station-field-value">{toSt?.name ?? 'Оберіть станцію'}</span>
            </span>
          </button>

          <button
            type="button"
            className="swap-btn"
            onClick={handleSwap}
            aria-label="Поміняти станції місцями"
          >
            <ArrowUpDown size={16} />
          </button>
        </div>

        {/* Saved routes chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          <button
            type="button"
            className={`chip-btn ${isSaved ? 'active' : ''}`}
            onClick={() => {
              hapticImpact('light');
              onToggleSaveRoute(fromId, toId);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Star size={12} fill={isSaved ? 'currentColor' : 'none'} />
            {isSaved ? 'Збережено' : 'В обране'}
          </button>

          {savedRoutes.map((r) => {
            const f = stationMap.get(r.from);
            const t = stationMap.get(r.to);
            if (!f || !t) return null;
            const active = r.from === fromId && r.to === toId;
            return (
              <button
                key={`${r.from}->${r.to}`}
                type="button"
                className={`chip-btn ${active ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setFromId(r.from);
                  setToId(r.to);
                  setSelectedOffset(null);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Bookmark size={11} />
                {f.name} → {t.name}
              </button>
            );
          })}
        </div>

        {/* Time mode & clock */}
        <div className="time-row">
          <div className="pill-toggle">
            <button
              type="button"
              className={timeMode === 'arriveBy' ? 'active' : ''}
              onClick={() => {
                hapticSelect();
                setTimeMode('arriveBy');
                setSelectedOffset(null);
              }}
            >
              Прибути до
            </button>
            <button
              type="button"
              className={timeMode === 'departAt' ? 'active' : ''}
              onClick={() => {
                hapticSelect();
                setTimeMode('departAt');
                setSelectedOffset(null);
              }}
            >
              Виїхати о
            </button>
          </div>

          <div className="time-input-group">
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                hapticSelect();
                setTimeMode('departAt');
                setTargetTime(currentHHMMPlus(0));
                setSelectedOffset(null);
              }}
            >
              Зараз
            </button>
            <input
              type="time"
              className="time-input"
              value={targetTime}
              onChange={(e) => {
                setTargetTime(e.target.value);
                setSelectedOffset(null);
              }}
            />
          </div>
        </div>

        {/* Entry/exit buffer */}
        <div className="buffer-row">
          <span className="buffer-label">Запас на вестибюль / ескалатор:</span>
          <div className="buffer-chips">
            {[0, 3, 5].map((val) => (
              <button
                key={val}
                type="button"
                className={`chip-btn ${bufferMin === val ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setBufferMin(val);
                  setSelectedOffset(null);
                }}
              >
                {val === 0 ? '0 хв' : `+${val} хв`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trip result */}
      {fromId === toId ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
          Оберіть різні станції відправлення та призначення
        </div>
      ) : activeTrip && calc ? (
        <div className="card">
          {calc.afterCloseNotice && (
            <div className="warn-banner" style={{ marginTop: 0, marginBottom: 12 }}>
              <strong>Вхід у метро вже зачинений:</strong> вестибюлі працюють до 22:00. Показано
              останній рейс дня (потрібно зайти до 22:00).
            </div>
          )}

          {calc.alternatives.length > 1 && (
            <div
              className="alt-tabs"
              style={{ gridTemplateColumns: `repeat(${calc.alternatives.length}, 1fr)` }}
            >
              {calc.alternatives.map((opt, idx) => {
                const label =
                  idx < calc.recommendedIndex
                    ? 'Раніше'
                    : idx === calc.recommendedIndex
                      ? 'Оптимально'
                      : 'Наступний';
                return (
                  <button
                    key={opt.boardFirstTrainMin}
                    type="button"
                    className={`alt-tab ${idx === activeIdx ? 'selected' : ''}`}
                    onClick={() => {
                      hapticSelect();
                      setSelectedOffset(idx);
                    }}
                  >
                    <div className="alt-tab-tag">{label}</div>
                    <div className="alt-tab-time">
                      {formatMin(opt.enterLobbyMin)} → {formatMin(opt.exitSurfaceMin)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="hero-summary">
            <div>
              <div className="hero-enter-label">
                {activeTrip.clampedTo22Close
                  ? 'Зайти у вестибюль до'
                  : bufferMin > 0
                    ? 'Зайти у вестибюль о'
                    : 'Посадка у вагон о'}
              </div>
              <div className="hero-enter-time">{formatMin(activeTrip.enterLobbyMin)}</div>
            </div>

            <div style={{ textAlign: 'right' }}>
              {timeMode === 'arriveBy' ? (
                <span
                  className={`hero-delta ${activeTrip.deltaFromTargetMin <= 0 ? 'ontime' : 'late'}`}
                >
                  {activeTrip.deltaFromTargetMin === 0
                    ? 'Точно в ціль'
                    : activeTrip.deltaFromTargetMin < 0
                      ? `Запас ${Math.abs(activeTrip.deltaFromTargetMin)} хв`
                      : `Пізніше на +${activeTrip.deltaFromTargetMin} хв`}
                </span>
              ) : (
                <span className="hero-delta">У дорозі {activeTrip.totalMinutes} хв</span>
              )}
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                На виході о <strong>{formatMin(activeTrip.exitSurfaceMin)}</strong> · {activeTrip.totalMinutes} хв
              </div>
            </div>
          </div>

          {activeTrip.smartHint && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 11px',
                borderRadius: 11,
                background: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
                fontSize: 12.5,
                fontWeight: 600,
                marginBottom: 12,
              }}
            >
              <Sparkles size={15} style={{ flexShrink: 0 }} />
              <span>{activeTrip.smartHint}</span>
            </div>
          )}

          <div className="timeline">
            {activeTrip.legs.map((leg, i) => {
              const prevTransfer = i > 0 ? activeTrip.transfers[i - 1] : null;
              return (
                <div
                  key={`${leg.line.id}-${i}`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  {prevTransfer && (
                    <div className="transfer-pill">
                      <span>
                        Пересадка {prevTransfer.fromStation.name} → {prevTransfer.toStation.name} (
                        {prevTransfer.walkMinutes} хв)
                      </span>
                      <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                        очікування: <strong>{prevTransfer.waitMinutes} хв</strong>
                      </span>
                    </div>
                  )}

                  <div className="leg-block">
                    <div className="leg-bar" style={{ backgroundColor: leg.line.color }} />
                    <div className="leg-body">
                      <div className="leg-row">
                        <span>{leg.fromStation.name}</span>
                        <span>{formatMin(leg.departMin)}</span>
                      </div>
                      <div className="leg-meta">
                        Лінія {leg.line.number} · у напрямку «{leg.directionTerminal.name}» (
                        {leg.stopsCount}{' '}
                        {leg.stopsCount === 1
                          ? 'перегін'
                          : leg.stopsCount < 5
                            ? 'перегони'
                            : 'перегонів'}
                        , {leg.arriveMin - leg.departMin} хв)
                      </div>
                      <div className="leg-row">
                        <span>{leg.toStation.name}</span>
                        <span>{formatMin(leg.arriveMin)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {activeTrip.requiresBefore22Entry && (
            <div className="warn-banner">
              <strong>Увага (рейс після 22:00):</strong> вестибюлі станцій метрополітену зачиняються о
              22:00. Щоб потрапити на цей поїзд, зайдіть на станцію до 22:00.
            </div>
          )}

          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="chip-btn"
              onClick={handleShare}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px' }}
            >
              <Share2 size={14} />
              Поділитися маршрутом
            </button>
          </div>
        </div>
      ) : null}

      {/* Station picker bottom sheet */}
      {pickerTarget && (
        <div className="sheet-backdrop" onClick={() => setPickerTarget(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <div className="sheet-title-row">
                <strong style={{ fontSize: 16 }}>
                  {pickerTarget === 'from' ? 'Звідки їдемо?' : 'Куди їдемо?'}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPickerTarget(null)}
                  aria-label="Закрити"
                >
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                className="search-input"
                placeholder="Пошук станції..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
            </div>

            <div className="sheet-list">
              {data.lines.map((line) => {
                const color = LINE_COLORS[line.number] || line.color;
                const q = search.trim().toLowerCase();
                const filtered = line.stations.filter((s) =>
                  s.name.toLowerCase().includes(q)
                );
                if (filtered.length === 0) return null;

                return (
                  <div key={line.id}>
                    <div className="line-group-title" style={{ color }}>
                      {line.number}. {line.name}
                    </div>
                    {filtered.map((st) => {
                      const isSel =
                        (pickerTarget === 'from' ? fromId : toId) === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          className={`station-option ${isSel ? 'selected' : ''}`}
                          onClick={() => {
                            hapticImpact('light');
                            if (pickerTarget === 'from') setFromId(st.id);
                            else setToId(st.id);
                            setSelectedOffset(null);
                            setPickerTarget(null);
                          }}
                        >
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              backgroundColor: color,
                              flexShrink: 0,
                            }}
                          />
                          <span>{st.name}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
