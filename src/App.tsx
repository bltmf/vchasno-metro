import { useEffect, useState } from 'react';
import { Clock, Info, Map as MapIcon, Monitor, Moon, Sun } from 'lucide-react';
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
import { RouteTab } from './components/RouteTab';
import { MapTab } from './components/MapTab';
import { AboutTab } from './components/AboutTab';

function detectDefaultDayType(): DayType {
  const day = new Date().getDay();
  return day === 0 || day === 6 ? 'weekend' : 'weekday';
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('route');
  const [dayType, setDayType] = useState<DayType>(detectDefaultDayType);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(getSystemColorScheme);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [savedRoutes, setSavedRoutes] = useState<Array<{ from: string; to: string }>>([
    { from: 'kholodna-hora', to: 'naukova' },
  ]);

  // Initialize Telegram SDK & load stored preferences
  useEffect(() => {
    initTelegramApp();

    storageGet('vchasno_theme').then((savedTheme) => {
      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
        setThemeMode(savedTheme);
      }
    });

    storageGet('vchasno_saved_routes').then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedRoutes(parsed);
      } catch {
        // Ignore invalid JSON
      }
    });

    fetch(`${import.meta.env.BASE_URL}data/schedule.json`)
      .then((r) => r.json())
      .then((d: ScheduleData) => setScheduleData(d))
      .catch((err) => console.error('Failed to load schedule.json', err));
  }, []);

  // Listen to OS / Telegram theme changes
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

  const cycleTheme = () => {
    hapticSelect();
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(themeMode) + 1) % order.length];
    handleChangeTheme(next);
  };

  const handleToggleSaveRoute = (from: string, to: string) => {
    setSavedRoutes((prev) => {
      const exists = prev.some((r) => r.from === from && r.to === to);
      const next = exists
        ? prev.filter((r) => !(r.from === from && r.to === to))
        : [...prev, { from, to }];
      storageSet('vchasno_saved_routes', JSON.stringify(next));
      return next;
    });
  };

  const ThemeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <div className="brand-stripes">
              <span style={{ height: 16, backgroundColor: '#D32C33' }} />
              <span style={{ height: 21, backgroundColor: '#0D79AF' }} />
              <span style={{ height: 13, backgroundColor: '#00914D' }} />
            </div>
          </div>
          <div>
            <div className="brand-title">Вчасно</div>
            <div className="brand-sub">Метро Харків</div>
          </div>
        </div>

        <div className="header-controls">
          <div className="pill-toggle" role="group" aria-label="День тижня">
            <button
              type="button"
              className={dayType === 'weekday' ? 'active' : ''}
              onClick={() => {
                hapticSelect();
                setDayType('weekday');
              }}
            >
              Будні
            </button>
            <button
              type="button"
              className={dayType === 'weekend' ? 'active' : ''}
              onClick={() => {
                hapticSelect();
                setDayType('weekend');
              }}
            >
              Вихідні
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            title={`Тема: ${themeMode}`}
            aria-label="Перемкнути тему"
          >
            <ThemeIcon size={16} />
          </button>
        </div>
      </header>

      <main className="app-content">
        {activeTab === 'route' &&
          (scheduleData ? (
            <RouteTab
              data={scheduleData}
              dayType={dayType}
              savedRoutes={savedRoutes}
              onToggleSaveRoute={handleToggleSaveRoute}
            />
          ) : (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              Завантаження розкладу...
            </div>
          ))}

        {activeTab === 'map' && <MapTab />}

        {activeTab === 'about' && (
          <AboutTab
            themeMode={themeMode}
            onChangeTheme={handleChangeTheme}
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
            <Clock size={19} />
            <span>Маршрут</span>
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
  );
}
