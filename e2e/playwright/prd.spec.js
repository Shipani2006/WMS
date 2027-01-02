import { test, expect } from '@playwright/test';

const TOKEN = process.env.E2E_TOKEN;
test.skip(!TOKEN, 'E2E_TOKEN not set');
test.beforeEach(async ({ page }) => { await page.addInitScript((t) => localStorage.setItem('claritas_token', t), TOKEN); });

test('dashboard shows the weight check panel', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.locator('.dash__check')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.dash__check')).toContainText(/weight check passed|do(es)? not match/i);
});

test('Delete Bale: the reason is required, and cancelling deletes nothing', async ({ page }) => {
  await page.goto('/wms-trans/reports/delete-bale');
  await page.getByLabel('Branch Filter').selectOption({ label: 'Cheemasandra-bangalore' });
  await page.locator('input[type=date]').first().fill('2026-11-01');
  await page.getByRole('button', { name: 'Search' }).click();
  const del = page.getByRole('button', { name: 'Delete', exact: true }).first();
  await del.waitFor({ timeout: 15000 });
  const before = await page.locator('tbody tr').count();
  await del.click();
  const confirm = page.getByRole('button', { name: 'Confirm' });
  await expect(confirm).toBeDisabled();                       // no reason yet
  await page.getByLabel(/reason for deleting/i).fill('abc');
  await expect(confirm).toBeDisabled();                       // too short
  await page.getByLabel(/reason for deleting/i).fill('test only - will cancel');
  await expect(confirm).toBeEnabled();
  await page.getByRole('button', { name: 'Cancel' }).click(); // never confirm: no data is deleted
  await expect(page.locator('tbody tr')).toHaveCount(before);
});

test('Delete Bale API refuses a delete with no reason', async ({ page }) => {
  await page.goto('/dashboard');
  const r = await page.evaluate(async (t) => {
    const x = await fetch('/api/wms-trans/delete-bale/999999999', { method: 'DELETE', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' });
    return { status: x.status, msg: (await x.json()).message };
  }, TOKEN);
  expect(r.status).toBe(400);
  expect(r.msg).toMatch(/reason/i);
});

test('a saved weighment carries its reconciliation result', async ({ page }) => {
  await page.goto('/dashboard');
  const r = await page.evaluate(async (t) => {
    const h = { Authorization: 'Bearer ' + t };
    const list = (await (await fetch('/api/wms/weighments', { headers: h })).json()).data;
    const rows = list.items || list;
    if (!rows.length) return null;
    return (await (await fetch('/api/wms/weighments/' + rows[0].id, { headers: h })).json()).data;
  }, TOKEN);
  test.skip(!r, 'no weighment saved yet');
  expect(r.reconciliation).toMatchObject({ mismatch: expect.any(Boolean) });
  expect(r.reconciliation.netWeight).toBe(Number(r.materialWeight));
});
