import { test, expect } from '@playwright/test';

test.describe('signed out', () => {
  test('protected URL redirects to /login', async ({ page }) => {
    await page.goto('/wms-trans/reports/summary');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  });

  test('empty submit shows field errors', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.getByText('Enter your username')).toBeVisible();
    await expect(page.getByText('Enter your password')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('password field is masked', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[name="password"]')).toHaveAttribute('type', 'password');
  });

  test('login scene animation is present and moving', async ({ page }) => {
    await page.goto('/login');
    const scene = page.locator('.login__scene svg');
    await expect(scene).toBeVisible();
    const anims = await page.evaluate(() => document.getAnimations().length);
    expect(anims).toBeGreaterThan(0);
  });

  test('a forged token is rejected and sends you to /login', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('claritas_token', 'not.a.real.token'));
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('phone width: login card stays inside the screen', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await ctx.newPage();
    await page.goto('/login');
    const box = await page.locator('form').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(376);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
    await ctx.close();
  });

  test('the API refuses a request with no token', async ({ request }) => {
    const r = await request.get('http://localhost:5100/api/wms-trans/dashboard');
    expect(r.status()).toBe(401);
  });
});
