/** API tests: HTTP requests to a running server (default http://localhost:5100). Read-only apart from sign-in audit rows. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, iso } from './helpers.js';

let token = null;
before(async () => { token = await login(); });
const authed = (name, fn) => test(name, async (t) => { if (!token) return t.skip('no TEST_USER/TEST_PASSWORD or sign-in failed'); await fn(); });
const envelope = (r) => { assert.equal(typeof r.json?.success, 'boolean', 'envelope has success'); assert.equal(typeof r.json?.message, 'string', 'envelope has message'); assert.ok('data' in r.json, 'envelope has data'); };

test('GET /health is up and reports the database', async () => {
  const r = await call('GET', '/health'); assert.equal(r.status, 200); envelope(r); assert.equal(r.json.data.database, 'connected');
});
test('unknown route returns a JSON 404', async () => {
  const r = await call('GET', '/does-not-exist'); assert.equal(r.status, 404); assert.equal(r.json?.success, false);
});

test('login validation: empty body -> 400, wrong password -> 401, non-string -> handled', async () => {
  assert.equal((await call('POST', '/auth/login', { body: {} })).status, 400);
  assert.equal((await call('POST', '/auth/login', { body: { username: 'qa-no-such-user', password: 'x' } })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { username: { $ne: 1 }, password: ['x'] } })).status, 400, 'object payloads are not accepted');
});

test('protected routes reject missing and bad tokens with 401', async () => {
  for (const p of ['/auth/me', '/wms-trans/dashboard', '/wms-trans/reports/bills?from=2026-12-01&to=2026-12-02', '/wms/van/orders', '/audit-logs']) {
    assert.equal((await call('GET', p)).status, 401, `${p} without token`);
    assert.equal((await call('GET', p, { token: 'not.a.jwt' })).status, 401, `${p} with bad token`);
  }
});

authed('login returns a token and user; /auth/me matches', async () => {
  const me = await call('GET', '/auth/me', { token }); assert.equal(me.status, 200); envelope(me);
  assert.ok(me.json.data.user.username); assert.ok(me.json.data.user.role); assert.equal(me.json.data.user.password_hash, undefined, 'no password hash leaks');
});

authed('dashboard: shape and sane numbers', async () => {
  const r = await call('GET', '/wms-trans/dashboard', { token }); assert.equal(r.status, 200); envelope(r);
  const d = r.json.data;
  for (const k of ['asOf', 'today', 'month', 'prevMonth', 'trend', 'byLocation', 'byType', 'recent', 'van', 'partners']) assert.ok(k in d, `has ${k}`);
  assert.equal(d.trend.length, 14, '14 days of trend'); assert.ok(d.trend.every((t) => t.bills >= 0 && t.kg >= 0));
  assert.ok(d.month.bills >= d.today.bills); assert.ok(d.recent.length <= 8);
  assert.ok(d.trend.at(-1).date === d.asOf, 'trend ends today');
});

authed('van options list locations, vendors, vans, items and material types', async () => {
  const r = await call('GET', '/wms/van/options', { token }); assert.equal(r.status, 200);
  const o = r.json.data; assert.ok(o.locations.length > 0); assert.ok(Array.isArray(o.vendors)); assert.ok(Array.isArray(o.vans)); assert.ok(o.items.length > 0); assert.deepEqual(o.materialTypes, ['Box Items', 'Mill Items', 'Metal Scraps']);
});

authed('van orders / sheets / reports respond for a date range', async () => {
  const to = iso(new Date()); const from = iso(new Date(Date.now() - 30 * 864e5));
  for (const p of ['orders', 'sheets', 'reports/detail', 'reports/monthly']) {
    const r = await call('GET', `/wms/van/${p}?from=${from}&to=${to}&locationId=0`, { token }); assert.equal(r.status, 200, p); assert.ok(Array.isArray(r.json.data), `${p} returns a list`);
  }
});

authed('van: unknown ids give 404 not a crash', async () => {
  assert.ok([404, 400].includes((await call('GET', '/wms/van/orders/999999999', { token })).status));
  assert.ok([404, 400].includes((await call('GET', '/wms/van/sheets/999999999', { token })).status));
});

authed('bill reports validate their dates', async () => {
  const bad = await call('GET', '/wms-trans/reports/bills?from=2026-12-10&to=2026-12-01', { token }); assert.equal(bad.status, 400, 'from after to');
  assert.equal((await call('GET', '/wms-trans/reports/bills?from=abc&to=def', { token })).status, 400, 'not dates');
  assert.equal((await call('GET', '/wms-trans/reports/bills', { token })).status, 400, 'missing dates');
});

authed('SQL-injection style input is treated as data', async () => {
  const r = await call('GET', `/wms-trans/reports/bills?from=2026-12-01&to=2026-12-02&billNo=${encodeURIComponent("' OR 1=1 --")}`, { token });
  assert.equal(r.status, 200); assert.deepEqual(r.json.data.items, [], 'matches nothing');
});

authed('admin-only routes: allowed for the admin user', async () => {
  const r = await call('GET', '/wms-trans/user-master', { token }); assert.equal(r.status, 200); assert.ok(r.json.data.items.every((u) => !('password_hash' in u)), 'no hashes in the user list');
});
