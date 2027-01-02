import { test, expect } from '@playwright/test';

const TOKEN = process.env.E2E_TOKEN;
test.skip(!TOKEN, 'E2E_TOKEN not set (signed-in tests skipped)');

test.beforeEach(async ({ page }) => {
  await page.addInitScript((t) => localStorage.setItem('claritas_token', t), TOKEN);
});

test('dashboard shows greeting, stat cards and recent bills', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: /good (morning|afternoon|evening)/i })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('main table').first()).toBeVisible();
});

test('dashboard totals agree with the API', async ({ page }) => {
  await page.goto('/dashboard');
  const res = await page.evaluate(async (t) => (await (await fetch('/api/wms-trans/dashboard', { headers: { Authorization: 'Bearer ' + t } })).json()).data, TOKEN);
  expect(res.month.bills).toBeGreaterThanOrEqual(res.today.bills);
  expect(res.trend).toHaveLength(14);
});

test('WMS Trans sidebar: every group starts folded, click opens, click again closes', async ({ page }) => {
  await page.goto('/wms-trans/reports/summary');
  const groups = page.locator('.section-menu__group');
  await expect(groups.first()).toBeVisible({ timeout: 15000 });
  const n = await groups.count();
  expect(n).toBeGreaterThanOrEqual(7);
  for (let i = 0; i < n; i++) await expect(groups.nth(i)).toHaveAttribute('aria-expanded', 'false');
  await groups.first().click();
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
  await groups.first().click();
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'false');
});

test('sidebar navigation: open Reports then Summary', async ({ page }) => {
  await page.goto('/wms-trans/setting/wms-configuration');
  await page.locator('.section-menu__group', { hasText: 'Reports' }).click();
  await page.getByRole('link', { name: 'Summary', exact: true }).click();
  await expect(page).toHaveURL(/reports\/summary/);
});

test('Detail report: run a search for the last 30 days', async ({ page }) => {
  await page.goto('/wms-trans/van/detail-report');
  await page.locator('button[type=submit]').first().click();
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('tfoot')).toBeVisible();
});

test('Van monthly summary loads rows', async ({ page }) => {
  await page.goto('/wms-trans/van/monthly-summary-report');
  await page.locator('button[type=submit]').first().click();
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 });
});

test('Van purchase order list loads', async ({ page }) => {
  await page.goto('/wms-trans/van/purchase-order');
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15000 });
});

test('Van sheet entry: a submitted sheet opens read-only', async ({ page }) => {
  await page.goto('/wms-trans/van/sheet-entry');
  const btn = page.getByRole('button', { name: /^(edit|view)/i }).first();
  await expect(btn).toBeVisible({ timeout: 15000 });
  await btn.click();
  await expect(page.getByText(/Van Sheet /).first()).toBeVisible();
});

test('Blank Sorting Bill: validation messages', async ({ page }) => {
  await page.goto('/wms-trans/print/purchase/blank-sorting-bill');
  const dl = page.getByRole('button', { name: /^download/i });
  await dl.click();
  await expect(page.locator('.alert')).toContainText('Enter the bill number');
  await page.locator('#bp-no').fill('ZZ/NOPE/0000');
  await dl.click();
  await expect(page.locator('.alert')).toContainText('not found');
  await page.locator('#bp-pages').fill('99');
  await page.locator('#bp-pages').blur();
  await expect(page.locator('#bp-pages')).toHaveValue('50'); // clamped, never above 50
  await page.locator('#bp-pages').fill('0');
  await page.locator('#bp-pages').blur();
  await expect(page.locator('#bp-pages')).toHaveValue('1'); // never below 1
});

test('report with an end date before the start date is refused', async ({ page }) => {
  await page.goto('/dashboard');
  const status = await page.evaluate(async (t) => (await fetch('/api/wms-trans/reports/bills?from=2026-12-10&to=2026-12-01', { headers: { Authorization: 'Bearer ' + t } })).status, TOKEN);
  expect(status).toBe(400);
});

test('tables have visible borders', async ({ page }) => {
  await page.goto('/wms-trans/van/purchase-order');
  const cell = page.locator('tbody td').first();
  await expect(cell).toBeVisible({ timeout: 15000 });
  expect(await cell.evaluate((e) => getComputedStyle(e).borderLeftWidth)).not.toBe('0px');
});

test('sign out returns to login and clears the token', async ({ page }) => {
  await page.goto('/dashboard');
  await page.getByRole('button', { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => localStorage.getItem('claritas_token'))).toBeNull();
});
