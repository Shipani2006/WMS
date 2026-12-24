import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

const TOKEN = process.env.E2E_TOKEN;
test.skip(!TOKEN, 'E2E_TOKEN not set');
test.use({ viewport: { width: 375, height: 812 } });

for (const path of ['/dashboard', '/wms-trans/van/purchase-order', '/wms-trans/van/sheet-entry', '/wms-trans/reports/summary', '/wms-trans/print/purchase/blank-sorting-bill']) {
  test(`no sideways page scroll at 375px: ${path}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('claritas_token', t), TOKEN);
    await page.goto(path);
    await page.locator('main').waitFor();
    await page.waitForTimeout(1500);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(w).toBeLessThanOrEqual(376);
  });
}
void PAGES;
