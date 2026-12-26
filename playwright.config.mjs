import { defineConfig } from '@playwright/test';
// PW_CHROMIUM: optional path to an already installed Chromium/Chrome
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 30000,
  expect: { timeout: 6000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4199/vchasno-metro/',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'uk-UA',
    timezoneId: 'Europe/Kiev',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: 'npx vite build --outDir node_modules/.e2e-dist && npx vite preview --outDir node_modules/.e2e-dist --port 4199 --host 127.0.0.1',
    url: 'http://127.0.0.1:4199/vchasno-metro/',
    env: { VITE_REMINDER_API_URL: 'http://127.0.0.1:8799' },
    timeout: 90000,
  },
});
