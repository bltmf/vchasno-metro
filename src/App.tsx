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

function dateToISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function parseISOOrToday(iso?: string): Date {
  const today = getTodayDate();
  if (!iso) return today;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return today;
  const parsed = new Date(parts[0], parts[1] - 1, parts[2]);
  return parsed < today ? today : parsed;
}

function getDefaultTargetTime(): string {
  const now = kyivNow();
  const total = now.getHours() * 60 + now.getMinutes();
  if (total >= 5 * 60 + 30 && total <= 20 * 60 + 45) {
    const rounded = Math.ceil((total + 45) / 5) * 5;
    return formatMin(rounded);
  }
  return '09:00';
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
      return {
        fromId: typeof p.fromId === 'string' ? p.fromId : null,
        toId: typeof p.toId === 'string' ? p.toId : null,
        timeMode: p.timeMode === 'departAt' ? 'departAt' : 'arriveBy',
        targetTime:
          typeof p.targetTime === 'string' && /^\d{2}:\d{2}$/.test(p.targetTime)
            ? p.targetTime
            : getDefaultTargetTime(),
        selectedDate: parseISOOrToday(p.dateISO),
      };
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return {
    fromId: null,
    toId: null,
    timeMode: 'arriveBy',
    targetTime: getDefaultTargetTime(),
    selectedDate: getTodayDate(),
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
  const [keyboardOpen, setKeyboardOpen] = useState<boolean>(false);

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
        if (typeof p.targetTime === 'string' && /^\d{2}:\d{2}$/.test(p.targetTime)) {
          setTargetTime(p.targetTime);
        }
        if (p.dateISO) setSelectedDate(parseISOOrToday(p.dateISO));
      } catch {
        // Ignore
      }
    });

    fetch(`${import.meta.env.BASE_URL}data/schedule.json`)
      .then((r) => r.json())
      .then((d: ScheduleData) => setScheduleData(d))
      .catch((err) => console.error('Failed to load schedule.json', err));

    return () => {
      unbindSafeAreas();
    };
  }, []);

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
                    onKeyboardOpenChange={setKeyboardOpen}
                  />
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
