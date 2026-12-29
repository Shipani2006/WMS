/** Integration tests: services talking to the real MySQL database (read-only SELECTs). */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/config/db.js';
import { listBills } from '../src/modules/wms-trans/bill-report.service.js';
import { getDashboard } from '../src/modules/wms-trans/dashboard.service.js';
import * as van from '../src/modules/wms/van.service.js';

after(async () => { await pool.end(); });
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('database is reachable', async () => { const [[r]] = await pool.query('SELECT 1 AS ok'); assert.equal(r.ok, 1); });

test('required tables exist', async () => {
  const need = ['users', 'roles', 'wms_locations', 'wms_items', 'wms_vans', 'wms_business_partners', 'wms_trans_bills', 'wms_weighments', 'wms_van_orders', 'wms_van_sheets', 'wms_van_sheet_items'];
  const [rows] = await pool.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
  const have = new Set(rows.map((r) => String(r.t).toLowerCase()));
  for (const t of need) assert.ok(have.has(t), `table ${t} exists`);
});

test('master data is present: locations, roles, an active admin', async () => {
  const [[l]] = await pool.query('SELECT COUNT(*) AS n FROM wms_locations'); assert.ok(l.n >= 1);
  const [roles] = await pool.query('SELECT code FROM roles'); for (const c of ['admin', 'head', 'supervisor', 'godown']) assert.ok(roles.some((r) => r.code === c), `role ${c}`);
  const [[a]] = await pool.query("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='admin' AND u.is_active=1"); assert.ok(a.n >= 1, 'at least one active admin');
});

test('no password is stored in plain text', async () => {
  const [rows] = await pool.query('SELECT username, password_hash FROM users');
  for (const u of rows) assert.match(String(u.password_hash), /^\$2[aby]\$\d\d\$.{53}$/, `${u.username} has a bcrypt hash`);
});

test('dashboard and Reports agree (same bill source)', async () => {
  const d = await getDashboard(); const now = new Date();
  const { items } = await listBills({ from: d.from, to: d.to });
  // Purchase bills bring material in; Sales bills and Delivery Chalans take it out
  const sides = { purchase: (r) => r.pType.startsWith('Purchase'), sales: (r) => r.pType.startsWith('Sales') || r.pType === 'Delivery Chalan' };
  for (const [side, is] of Object.entries(sides)) {
    const rows = items.filter(is);
    assert.equal(rows.length, d.period[side].bills, `period ${side} bill count`);
    const kg = rows.reduce((s, r) => s + r.netWeight, 0);
    assert.ok(Math.abs(kg - d.period[side].kg) < 0.5, `period ${side} weight ${kg} vs ${d.period[side].kg}`);
    const byPlace = d.byLocation.reduce((s, r) => s + r[`${side}Kg`], 0);
    assert.ok(Math.abs(byPlace - d.period[side].kg) < 0.5, `${side} by location adds up`);
  }
  const stock = d.byLocation.reduce((s, r) => s + r.stockKg, 0);
  assert.ok(Math.abs(stock - d.stock.looseKg - d.stock.baleKg) < 0.5, 'stock by location adds up');
});

test('dashboard filters by period and location', async () => {
  const d = await getDashboard({ from: '2026-12-01', to: '2026-12-10', locationId: '2' });
  assert.equal(d.trend.length, 10); assert.ok(d.byLocation.length <= 1, 'one location only');
  const year = await getDashboard({ from: '2026-01-01', to: '2026-12-31' });
  assert.equal(year.trend.length, 12, 'a long period is grouped by month');
  await assert.rejects(getDashboard({ from: '2026-12-10', to: '2026-12-01' }));
  await assert.rejects(getDashboard({ from: 'abc' }));
});

test('van: detail report equals the sum in the monthly report', async () => {
  const to = iso(new Date()); const from = '2026-01-01';
  const detail = await van.detailReport({ from, to, locationId: 0 }); const monthly = await van.monthlyReport({ from, to, locationId: 0 });
  const a = detail.reduce((s, r) => s + r.profit, 0); const b = monthly.reduce((s, r) => s + r.profit, 0);
  assert.ok(Math.abs(a - b) < 0.05, `profit detail ${a} vs monthly ${b}`);
  assert.ok(Math.abs(detail.reduce((s, r) => s + r.kgs, 0) - monthly.reduce((s, r) => s + r.kgs, 0)) < 0.05, 'kgs');
});

test('van: submitted sheets have finite, non-negative figures', async () => {
  const rows = await van.detailReport({ from: '2026-01-01', to: iso(new Date()), locationId: 0 });
  // an empty database (e.g. a fresh local one) has no sheets to check; every sheet that exists must be sane
  for (const r of rows) assert.ok(Number.isFinite(r.profit) && Number.isFinite(r.totalVanCost) && r.kgs >= 0, `${r.vendor}`);
});

test('contract: van order/sheet links are consistent', async () => {
  const [bad] = await pool.query("SELECT o.id FROM wms_van_orders o WHERE o.status='closed' AND NOT EXISTS (SELECT 1 FROM wms_van_sheets s WHERE s.order_id=o.id) LIMIT 5");
  assert.equal(bad.length, 0, `closed orders without a sheet: ${bad.map((b) => b.id)}`);
  const [orph] = await pool.query('SELECT s.id FROM wms_van_sheets s LEFT JOIN wms_van_orders o ON o.id=s.order_id WHERE o.id IS NULL LIMIT 5');
  assert.equal(orph.length, 0, 'sheets without an order');
  const [open] = await pool.query("SELECT o.id FROM wms_van_orders o JOIN wms_van_sheets s ON s.order_id=o.id WHERE o.status='open' LIMIT 5");
  assert.equal(open.length, 0, 'open orders that already have a sheet');
});

test('dashboard lists weight mismatches, and every listed bill really does not reconcile', async () => {
  const d = await getDashboard();
  assert.ok(Array.isArray(d.weightMismatches));
  for (const m of d.weightMismatches) assert.ok(Math.abs(m.itemsTotal - m.netWeight) > 0.5, `${m.billNo} is flagged but reconciles`);
  const [[r]] = await pool.query(`SELECT COUNT(*) AS n FROM (SELECT w.id FROM wms_weighments w JOIN wms_weighment_items i ON i.weighment_id=w.id GROUP BY w.id, w.material_weight HAVING ABS(w.material_weight - SUM(i.material_weight)) > 0.5) x`);
  assert.equal(Math.min(Number(r.n), 10), d.weightMismatches.length, 'dashboard list matches the database (max 10 shown)');
});
