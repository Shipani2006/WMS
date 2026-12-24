import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

const TOKEN = process.env.E2E_TOKEN;
test.skip(!TOKEN, 'E2E_TOKEN not set (signed-in tests skipped)');

test.beforeEach(async ({ page }) => {
  await page.addInitScript((t) => localStorage.setItem('claritas_token', t), TOKEN);
});

for (const path of PAGES) {
  test(`opens ${path} without errors`, async ({ page }) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push('js: ' + e.message));
    page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) problems.push(`api ${r.status()} ${r.url()}`); });
    await page.goto(path);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/something went wrong|unexpected error/i)).toHaveCount(0);
    expect(problems, problems.join('\n')).toEqual([]);
  });
}
