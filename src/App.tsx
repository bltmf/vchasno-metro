import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CalendarClock, Info, Map as MapIcon, Moon, Sun } from 'lucide-react';
import type { DayType, ScheduleData, TabId, ThemeMode, TimeMode } from './types';
import { kyivNow } from './lib/kyivTime';
import { formatMin } from './lib/router';
import {
  bindTelegramSafeAreas,
  getSystemColorScheme,
  getTg,
  hapticSelect,
  initTelegramApp,
  storageGet,
  storageSet,
  syncTelegramChromeColors,
} from './lib/telegram';
import { PlanTab } from './components/PlanTab';
import { MapTab } from './components/MapTab';
import { AboutTab } from './components/AboutTab';

interface PersistedPlanState {
  fromId: string | null;
  toId: string | null;
  timeMode: TimeMode;
  targetTime: string;
  dateISO: string; // YYYY-MM-DD
}

function getTodayDate(): Date {
  const n = kyivNow();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function dateToISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function parseISOOrNull(iso?: string): Date | null {
  if (!iso) return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function parseClockMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Smart Kyiv-aware initial date & time so late-evening opens default to tomorrow morning instead of past trains. */
function getSmartDefaultDateTime(): { selectedDate: Date; targetTime: string } {
  const now = kyivNow();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const total = now.getHours() * 60 + now.getMinutes();

  if (total >= 21 * 60 + 40) {
    return { selectedDate: addDays(today, 1), targetTime: '09:00' };
  }
  if (total >= 20 * 60 + 45) {
    const capped = Math.min(22 * 60, Math.ceil((total + 35) / 5) * 5);
    return { selectedDate: today, targetTime: formatMin(capped) };
  }
  if (total >= 5 * 60 + 30) {
    const rounded = Math.ceil((total + 45) / 5) * 5;
    return { selectedDate: today, targetTime: formatMin(rounded) };
  }
  return { selectedDate: today, targetTime: '09:00' };
}

function resolvePersistedDateTime(
  dateISO?: string,
  targetTime?: string
): { selectedDate: Date; targetTime: string } {
  const fallback = getSmartDefaultDateTime();
  const parsed = parseISOOrNull(dateISO);
  if (!parsed) return fallback;

  const now = kyivNow();
  const today = getTodayDate();
  if (parsed < today) return fallback;

  const validTime =
    typeof targetTime === 'string' && /^\d{2}:\d{2}$/.test(targetTime) ? targetTime : null;
  if (!validTime) return { selectedDate: parsed, targetTime: fallback.targetTime };

  const isToday = parsed.getTime() === today.getTime();
  if (isToday) {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (parseClockMinutes(validTime) < nowMin - 5) {
      return fallback;
    }
  }
  return { selectedDate: parsed, targetTime: validTime };
}

function readInitialPlanSync(): {
  fromId: string | null;
  toId: string | null;
  timeMode: TimeMode;
  targetTime: string;
  selectedDate: Date;
} {
  try {
    const raw = localStorage.getItem('vchasno_plan_state');
    if (raw) {
      const p = JSON.parse(raw) as Partial<PersistedPlanState>;
      const dt = resolvePersistedDateTime(p.dateISO, p.targetTime);
      return {
        fromId: typeof p.fromId === 'string' ? p.fromId : null,
        toId: typeof p.toId === 'string' ? p.toId : null,
        timeMode: p.timeMode === 'departAt' ? 'departAt' : 'arriveBy',
        targetTime: dt.targetTime,
        selectedDate: dt.selectedDate,
      };
    }
  } catch {
    // Ignore corrupt localStorage
  }
  const dt = getSmartDefaultDateTime();
  return {
    fromId: null,
    toId: null,
    timeMode: 'arriveBy',
    targetTime: dt.targetTime,
    selectedDate: dt.selectedDate,
  };
}

function dayTypeFromDate(d: Date): DayType {
  const dow = d.getDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
}

const NAV_ITEMS: Array<{ id: TabId; label: string; Icon: typeof CalendarClock }> = [
  { id: 'route', label: 'Спланувати', Icon: CalendarClock },
  { id: 'map', label: 'Схема', Icon: MapIcon },
  { id: 'about', label: 'Про проєкт', Icon: Info },
];

const TAB_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? 40 : -40,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir === 0 ? 0 : dir > 0 ? -40 : 40,
    opacity: 0,
  }),
};

export function App() {
  const initialPlan = useState(readInitialPlanSync)[0];

  const [activeTab, setActiveTab] = useState<TabId>('route');
  const [tabDir, setTabDir] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<Date>(initialPlan.selectedDate);
  const [fromId, setFromId] = useState<string | null>(initialPlan.fromId);
  const [toId, setToId] = useState<string | null>(initialPlan.toId);
  const [timeMode, setTimeMode] = useState<TimeMode>(initialPlan.timeMode);
  const [targetTime, setTargetTime] = useState<string>(initialPlan.targetTime);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('vchasno_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return getSystemColorScheme();
  });
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [scheduleError, setScheduleError] = useState<boolean>(false);
  const [keyboardOpen, setKeyboardOpen] = useState<boolean>(false);

  const loadSchedule = useCallback(() => {
    setScheduleError(false);
    fetch(`${import.meta.env.BASE_URL}data/schedule.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: ScheduleData) => setScheduleData(d))
      .catch((err) => {
        console.error('Failed to load schedule.json', err);
        setScheduleError(true);
      });
  }, []);

  const dayType: DayType = dayTypeFromDate(selectedDate);

  useEffect(() => {
    const isMap = activeTab === 'map';
    document.documentElement.classList.toggle('tab-map-locked', isMap);
    if (isMap) window.scrollTo({ top: 0 });
    return () => {
      document.documentElement.classList.remove('tab-map-locked');
    };
  }, [activeTab]);

  useEffect(() => {
    initTelegramApp();
    const unbindSafeAreas = bindTelegramSafeAreas();

    storageGet('vchasno_theme').then((savedTheme) => {
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setThemeMode(savedTheme);
      } else if (savedTheme === 'system') {
        const resolved = getSystemColorScheme();
        setThemeMode(resolved);
        storageSet('vchasno_theme', resolved);
      }
    });

    storageGet('vchasno_plan_state').then((raw) => {
      if (!raw) return;
      try {
        const p = JSON.parse(raw) as Partial<PersistedPlanState>;
        if (typeof p.fromId === 'string' || p.fromId === null) setFromId(p.fromId ?? null);
        if (typeof p.toId === 'string' || p.toId === null) setToId(p.toId ?? null);
        if (p.timeMode === 'departAt' || p.timeMode === 'arriveBy') setTimeMode(p.timeMode);
        const dt = resolvePersistedDateTime(p.dateISO, p.targetTime);
        setSelectedDate(dt.selectedDate);
        setTargetTime(dt.targetTime);
      } catch {
        // Ignore
      }
    });

    loadSchedule();

    return () => {
      unbindSafeAreas();
    };
  }, [loadSchedule]);

  // Persist planner state to localStorage + Telegram CloudStorage whenever it changes
  useEffect(() => {
    const payload: PersistedPlanState = {
      fromId,
      toId,
      timeMode,
      targetTime,
      dateISO: dateToISO(selectedDate),
    };
    storageSet('vchasno_plan_state', JSON.stringify(payload));
  }, [fromId, toId, timeMode, targetTime, selectedDate]);

  useEffect(() => {
    syncTelegramChromeColors(themeMode);
    const tg = getTg();
    const reapply = () => syncTelegramChromeColors(themeMode);
    tg?.onEvent?.('themeChanged', reapply);
    tg?.onEvent?.('fullscreenChanged', reapply);
    return () => {
      tg?.offEvent?.('themeChanged', reapply);
      tg?.offEvent?.('fullscreenChanged', reapply);
    };
  }, [themeMode]);

  const handleChangeTheme = (next: ThemeMode) => {
    setThemeMode(next);
    storageSet('vchasno_theme', next);
  };

  const cycleTheme = () => {
    hapticSelect();
    handleChangeTheme(themeMode === 'light' ? 'dark' : 'light');
  };

  const handleChangeTimeModeAndValue = useCallback((mode: TimeMode, time: string) => {
    setTimeMode(mode);
    setTargetTime(time);
  }, []);

  const handleResetPlan = useCallback(() => {
    const dt = getSmartDefaultDateTime();
    setFromId(null);
    setToId(null);
    setTimeMode('arriveBy');
    setSelectedDate(dt.selectedDate);
    setTargetTime(dt.targetTime);
  }, []);

  const ThemeIcon = themeMode === 'light' ? Sun : Moon;
  const activeTabIdx = NAV_ITEMS.findIndex((i) => i.id === activeTab);

  return (
    <MotionConfig reducedMotion="user">
      <div className="ambient-bg" aria-hidden="true" />

      <div className={`app-shell ${keyboardOpen ? 'keyboard-open' : ''}`} data-tab={activeTab}>
        {/* Top frosted gradient veil behind Telegram status bar & Fullscreen floating controls */}
        <div className="chrome-fade-top" aria-hidden="true" />
        <header className="app-header">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <img
                src={`${import.meta.env.BASE_URL}logo.png`}
                alt="Вчасно"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div className="brand-title">
              {activeTab === 'map'
                ? 'Схема метро'
                : activeTab === 'about'
                  ? 'Про проєкт'
                  : 'Вчасно'}
            </div>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            title={`Тема: ${themeMode}`}
            aria-label="Перемкнути тему"
          >
            <ThemeIcon size={17} />
          </button>
        </header>

        <main className="app-content" style={{ overflowX: 'clip' }}>
          <AnimatePresence mode="wait" custom={tabDir} initial={false}>
            <motion.div
              key={activeTab}
              custom={tabDir}
              variants={TAB_SLIDE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'route' &&
                (scheduleData ? (
                  <PlanTab
                    data={scheduleData}
                    selectedDate={selectedDate}
                    onChangeDate={setSelectedDate}
                    dayType={dayType}
                    fromId={fromId}
                    toId={toId}
                    onChangeFrom={setFromId}
                    onChangeTo={setToId}
                    timeMode={timeMode}
                    targetTime={targetTime}
                    onChangeTimeModeAndValue={handleChangeTimeModeAndValue}
                    onResetPlan={handleResetPlan}
                    onKeyboardOpenChange={setKeyboardOpen}
                  />
                ) : scheduleError ? (
                  <div
                    className="glass-card"
                    style={{
                      textAlign: 'center',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div>Не вдалося завантажити розклад. Перевірте інтернет-з’єднання.</div>
                    <button
                      type="button"
                      className="chip-btn active"
                      onClick={() => {
                        hapticSelect();
                        loadSchedule();
                      }}
                    >
                      Спробувати ще раз
                    </button>
                  </div>
                ) : (
                  <div
                    className="glass-card"
                    style={{ textAlign: 'center', color: 'var(--text-secondary)' }}
                  >
                    Завантаження розкладу...
                  </div>
                ))}

              {activeTab === 'map' && <MapTab data={scheduleData} dayType={dayType} />}

              {activeTab === 'about' && <AboutTab />}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bottom frosted gradient veil behind bottom-nav AND phone 3-button / gesture nav bar */}
        <div
          className={`chrome-fade-bottom ${keyboardOpen ? 'hidden' : ''}`}
          aria-hidden="true"
        />

        <nav
          className={`bottom-nav ${keyboardOpen ? 'hidden' : ''}`}
          aria-label="Основна навігація"
        >
          <div className="bottom-nav-inner">
            <span
              className="seg-lens"
              style={{
                width: `${100 / NAV_ITEMS.length}%`,
                transform: `translate3d(${activeTabIdx * 100}%, 0, 0)`,
              }}
            />
            {NAV_ITEMS.map(({ id, label, Icon }, idx) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`nav-tab ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    if (activeTab === id) return;
                    hapticSelect();
                    setTabDir(idx > activeTabIdx ? 1 : -1);
                    setKeyboardOpen(false);
                    setActiveTab(id);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Icon size={19} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </MotionConfig>
  );
}
