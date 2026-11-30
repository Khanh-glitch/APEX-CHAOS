import { existsSync } from 'node:fs';
import { defineConfig, chromium } from '@playwright/test';

const port = Number(process.env.APEX_RELEASE_PORT || 4187);
const baseURL = `http://127.0.0.1:${port}/html/apex/`;
const localBrowser = process.platform === 'win32' && !existsSync(chromium.executablePath())
  ? ['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  : undefined;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || localBrowser;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: 'reports/playwright', open: 'never' }]],
  outputDir: 'reports/playwright-artifacts',
  use: { baseURL, browserName: 'chromium', headless: true, viewport: { width: 1440, height: 900 },
    actionTimeout: 15000, navigationTimeout: 30000, trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {} },
  webServer: { command: 'node tools/serveRelease.mjs', url: `${baseURL}index.html`,
    timeout: 30000, reuseExistingServer: false },
});
