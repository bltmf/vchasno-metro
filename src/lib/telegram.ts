interface SafeAreaInsets {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id?: number;
    };
  };
  colorScheme?: 'light' | 'dark';
  isFullscreen?: boolean;
  viewportStableHeight?: number;
  safeAreaInset?: SafeAreaInsets;
  contentSafeAreaInset?: SafeAreaInsets;
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
  requestWriteAccess?: (callback: (granted: boolean) => void) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    selectionChanged: () => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
  CloudStorage?: {
    getItem: (key: string, cb: (err: unknown, val?: string) => void) => void;
    setItem: (key: string, val: string, cb?: (err: unknown, ok?: boolean) => void) => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTg(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramApp(): void {
  const tg = getTg();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
  } catch {
    // Ignore in plain browser preview
  }
}

export function getSystemColorScheme(): 'light' | 'dark' {
  const tgScheme = getTg()?.colorScheme;
  if (tgScheme === 'dark' || tgScheme === 'light') return tgScheme;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

/**
 * Syncs Telegram 8.0+ Fullscreen & Main App safe-area insets (status bar + Telegram floating buttons)
 * into CSS custom properties so both Full Size and Full Screen modes look pixel-perfect.
 */
export function bindTelegramSafeAreas(): () => void {
  const apply = () => {
    const tg = getTg();
    const root = document.documentElement;
    if (!tg) return;

    const isFs = Boolean(tg.isFullscreen);
    root.setAttribute('data-fullscreen', isFs ? 'true' : 'false');

    const topSafe = tg.safeAreaInset?.top ?? 0;
    const topContent = tg.contentSafeAreaInset?.top ?? 0;
    const botSafe = tg.safeAreaInset?.bottom ?? 0;
    const botContent = tg.contentSafeAreaInset?.bottom ?? 0;

    if (topSafe + topContent > 0) {
      root.style.setProperty('--app-safe-top', `${Math.round(topSafe + topContent)}px`);
    } else if (isFs) {
      // Fallback when Android WebView enters fullscreen before inset event fires
      root.style.setProperty(
        '--app-safe-top',
        'calc(max(env(safe-area-inset-top, 0px), var(--tg-safe-area-inset-top, 28px)) + var(--tg-content-safe-area-inset-top, 56px))'
      );
    } else {
      root.style.removeProperty('--app-safe-top');
    }

    if (botSafe + botContent > 0) {
      root.style.setProperty('--app-safe-bottom', `${Math.round(botSafe + botContent)}px`);
    } else {
      root.style.removeProperty('--app-safe-bottom');
    }

    if (tg.viewportStableHeight && tg.viewportStableHeight > 300) {
      root.style.setProperty('--app-vh', `${Math.round(tg.viewportStableHeight)}px`);
    } else {
      root.style.removeProperty('--app-vh');
    }
  };

  apply();
  const t1 = window.setTimeout(apply, 150);
  const t2 = window.setTimeout(apply, 500);

  const tg = getTg();
  const events = ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged', 'viewportChanged'];
  for (const ev of events) tg?.onEvent?.(ev, apply);

  return () => {
    window.clearTimeout(t1);
    window.clearTimeout(t2);
    for (const ev of events) tg?.offEvent?.(ev, apply);
  };
}

export function syncTelegramChromeColors(resolvedTheme: 'light' | 'dark'): void {
  const appBg = resolvedTheme === 'dark' ? '#1B1B1F' : '#EEEDE0';
  const root = document.documentElement;

  // Defeat Android WebView / MIUI Auto-Darkening and Telegram Main App inline theme overrides
  root.setAttribute('data-theme', resolvedTheme);
  root.style.colorScheme = resolvedTheme === 'light' ? 'only light' : 'dark';
  root.style.backgroundColor = appBg;
  if (document.body) {
    document.body.style.backgroundColor = appBg;
  }

  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = resolvedTheme === 'light' ? 'only light' : 'dark';
  }

  const applyNative = () => {
    const tg = getTg();
    if (!tg) return;
    try {
      tg.setHeaderColor?.(appBg);
      tg.setBackgroundColor?.(appBg);
      tg.setBottomBarColor?.(appBg);
    } catch {
      // Older client fallback
    }
  };

  applyNative();
  window.setTimeout(applyNative, 180);
}

export function hapticSelect(): void {
  try {
    getTg()?.HapticFeedback?.selectionChanged();
  } catch {
    // Ignore
  }
}

export function hapticImpact(style: 'light' | 'medium' = 'light'): void {
  try {
    getTg()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // Ignore
  }
}

function safeLocalGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage may be blocked by browser privacy settings
  }
}

export async function storageGet(key: string): Promise<string | null> {
  const local = safeLocalGet(key);
  const cloud = getTg()?.CloudStorage;
  if (!cloud || !getTg()?.initData) return local;

  return new Promise((resolve) => {
    try {
      cloud.getItem(key, (err, val) => {
        if (err || val === undefined || val === '') {
          resolve(local);
        } else {
          safeLocalSet(key, val);
          resolve(val);
        }
      });
    } catch {
      resolve(local);
    }
  });
}

export function storageSet(key: string, value: string): void {
  safeLocalSet(key, value);
  const cloud = getTg()?.CloudStorage;
  if (!cloud || !getTg()?.initData) return;
  try {
    cloud.setItem(key, value);
  } catch {
    // Ignore
  }
}
