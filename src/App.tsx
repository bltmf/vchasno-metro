import { useEffect, useState } from 'react';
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

  return (
    <>
      {/* Subtle atmospheric orbs so Liquid Glass blurs softly */}
      <div className="ambient-bg" aria-hidden="true">
        <div className="ambient-orb orb-1" />
        <div className="ambient-orb orb-2" />
        <div className="ambient-orb orb-3" />
      </div>

      <div className="app-shell">
        <header className="app-header">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <img
                src={`${import.meta.env.BASE_URL}logo.png`}
                alt="Вчасно"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div className="brand-title">Вчасно</div>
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

        <main className="app-content">
          {activeTab === 'route' &&
            (scheduleData ? (
              <PlanTab
                data={scheduleData}
                selectedDate={selectedDate}
                onChangeDate={setSelectedDate}
                dayType={dayType}
                bufferMin={bufferMin}
                onCycleBuffer={handleCycleBuffer}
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
        </main>

        <nav className="bottom-nav" aria-label="Основна навігація">
          <div className="bottom-nav-inner">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'route' ? 'active' : ''}`}
              onClick={() => {
                hapticSelect();
                setActiveTab('route');
              }}
            >
              <CalendarClock size={19} />
              <span>Спланувати</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'map' ? 'active' : ''}`}
              onClick={() => {
                hapticSelect();
                setActiveTab('map');
              }}
            >
              <MapIcon size={19} />
              <span>Схема</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => {
                hapticSelect();
                setActiveTab('about');
              }}
            >
              <Info size={19} />
              <span>Про проєкт</span>
            </button>
          </div>
        </nav>
      </div>
    </>
  );
}
