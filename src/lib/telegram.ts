interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id?: number;
    };
  };
  colorScheme?: 'light' | 'dark';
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

export function syncTelegramChromeColors(resolvedTheme: 'light' | 'dark'): void {
  const tg = getTg();
  if (!tg) return;
  const appBg = resolvedTheme === 'dark' ? '#1B1B1F' : '#EEEDE0';
  const barBg = resolvedTheme === 'dark' ? '#1B1B1F' : '#EEEDE0';
  try {
    tg.setHeaderColor?.(appBg);
    tg.setBackgroundColor?.(appBg);
    tg.setBottomBarColor?.(barBg);
  } catch {
    // Older client fallback
  }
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

export async function storageGet(key: string): Promise<string | null> {
  const local = localStorage.getItem(key);
  const cloud = getTg()?.CloudStorage;
  if (!cloud || !getTg()?.initData) return local;

  return new Promise((resolve) => {
    try {
      cloud.getItem(key, (err, val) => {
        if (err || val === undefined || val === '') {
          resolve(local);
        } else {
          localStorage.setItem(key, val);
          resolve(val);
        }
      });
    } catch {
      resolve(local);
    }
  });
}

export function storageSet(key: string, value: string): void {
  localStorage.setItem(key, value);
  const cloud = getTg()?.CloudStorage;
  if (!cloud || !getTg()?.initData) return;
  try {
    cloud.setItem(key, value);
  } catch {
    // Ignore
  }
}
