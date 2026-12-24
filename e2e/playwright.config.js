import { defineConfig } from '@playwright/test';

// Runs against the already-running dev servers (client :5174, API :5100). Uses the installed Chrome.
export default defineConfig({
  testDir: './playwright',
  timeout: 45_000,
  retries: 1,
  workers: 2,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5174',
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
