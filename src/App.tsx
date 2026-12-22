import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CalendarClock, Info, Map as MapIcon, Monitor, Moon, Sun } from 'lucide-react';
import type { DayType, ScheduleData, TabId, ThemeMode } from './types';
import {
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

const DOCK_SPRING = { type: 'spring' as const, stiffness: 440, damping: 32, mass: 0.78 };

function getTodayDate(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

function dayTypeFromDate(d: Date): DayType {
  const dow = d.getDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('route');
  const [selectedDate, setSelectedDate] = useState<Date>(getTodayDate);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(getSystemColorScheme);
  const [bufferMin, setBufferMin] = useState<number>(3);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState<boolean>(false);

  const dayType: DayType = dayTypeFromDate(selectedDate);

  useEffect(() => {
    initTelegramApp();

    storageGet('vchasno_theme').then((savedTheme) => {
      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
        setThemeMode(savedTheme);
      }
    });

    storageGet('vchasno_buffer').then((savedBuf) => {
      const n = Number(savedBuf);
      if (n === 0 || n === 3 || n === 5) setBufferMin(n);
    });

    fetch(`${import.meta.env.BASE_URL}data/schedule.json`)
      .then((r) => r.json())
      .then((d: ScheduleData) => setScheduleData(d))
      .catch((err) => console.error('Failed to load schedule.json', err));
  }, []);

  useEffect(() => {
    const updateSys = () => setSystemScheme(getSystemColorScheme());
    const tg = getTg();
    tg?.onEvent?.('themeChanged', updateSys);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', updateSys);

    return () => {
      tg?.offEvent?.('themeChanged', updateSys);
      mq?.removeEventListener?.('change', updateSys);
    };
  }, []);

  const resolvedTheme: 'light' | 'dark' = themeMode === 'system' ? systemScheme : themeMode;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    syncTelegramChromeColors(resolvedTheme);
  }, [resolvedTheme]);

  const handleChangeTheme = (next: ThemeMode) => {
    setThemeMode(next);
    storageSet('vchasno_theme', next);
  };

  const handleChangeBuffer = (val: number) => {
    setBufferMin(val);
    storageSet('vchasno_buffer', String(val));
  };

  const handleCycleBuffer = () => {
    const opts = [0, 3, 5];
    const next = opts[(opts.indexOf(bufferMin) + 1) % opts.length];
    handleChangeBuffer(next);
  };

  const cycleTheme = () => {
    hapticSelect();
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(themeMode) + 1) % order.length];
    handleChangeTheme(next);
  };

  const ThemeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;

  const navItems: Array<{ id: TabId; label: string; Icon: typeof CalendarClock }> = [
    { id: 'route', label: 'Спланувати', Icon: CalendarClock },
    { id: 'map', label: 'Схема', Icon: MapIcon },
    { id: 'about', label: 'Про проєкт', Icon: Info },
  ];

  return (
    <MotionConfig reducedMotion="user">
      {/* Subtle atmospheric orbs so Liquid Glass blurs softly */}
      <div className="ambient-bg" aria-hidden="true">
        <div className="ambient-orb orb-1" />
        <div className="ambient-orb orb-2" />
        <div className="ambient-orb orb-3" />
      </div>

      <div className={`app-shell ${keyboardOpen ? 'keyboard-open' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <motion.div
              className="brand-mark"
              aria-hidden="true"
              whileTap={{ scale: 0.92 }}
              transition={DOCK_SPRING}
            >
              <img
                src={`${import.meta.env.BASE_URL}logo.png`}
                alt="Вчасно"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </motion.div>
            <div className="brand-title">Вчасно</div>
          </div>

          <motion.button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            whileTap={{ scale: 0.9 }}
            title={`Тема: ${themeMode}`}
            aria-label="Перемкнути тему"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={themeMode}
                initial={{ opacity: 0, rotate: -35, scale: 0.7 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 35, scale: 0.7 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: 'inline-flex' }}
              >
                <ThemeIcon size={17} />
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </header>

        <main className="app-content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'route' &&
                (scheduleData ? (
                  <PlanTab
                    data={scheduleData}
                    selectedDate={selectedDate}
                    onChangeDate={setSelectedDate}
                    dayType={dayType}
                    bufferMin={bufferMin}
                    onCycleBuffer={handleCycleBuffer}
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

              {activeTab === 'map' && <MapTab />}

              {activeTab === 'about' && (
                <AboutTab
                  themeMode={themeMode}
                  onChangeTheme={handleChangeTheme}
                  bufferMin={bufferMin}
                  onChangeBuffer={handleChangeBuffer}
                  updatedAt={scheduleData?.updatedAt}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <AnimatePresence>
          {!keyboardOpen && (
            <motion.nav
              key="bottom-dock"
              className="bottom-nav"
              aria-label="Основна навігація"
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 28 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="bottom-nav-inner">
                {navItems.map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <motion.button
                      key={id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      className={`nav-tab ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        if (activeTab !== id) hapticSelect();
                        setActiveTab(id);
                      }}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="dock-lens"
                          className="glass-lens"
                          transition={DOCK_SPRING}
                        />
                      )}
                      <span
                        className="lens-content"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        <Icon size={19} />
                        <span>{label}</span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
