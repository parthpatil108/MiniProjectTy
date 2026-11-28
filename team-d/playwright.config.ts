import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const localChrome = 'C:/Users/HP/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';

export default defineConfig({
  testDir: './test',
  testMatch: ['**/portal.spec.ts'],
  timeout: 30000,
  use: {
    baseURL: process.env.PORTAL_URL || 'http://localhost:3000',
    headless: true,
    ...(fs.existsSync(localChrome) ? { launchOptions: { executablePath: localChrome } } : {}),
  },
});
