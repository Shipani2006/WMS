/** Unit tests: pure functions, no server and no database. Run: npm test --prefix server */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/utils/AppError.js';
import { sendError, sendSuccess } from '../src/utils/response.js';
import { encrypt, decrypt } from '../src/utils/secretBox.js';
import { lockedMinutes, recordFailure, recordSuccess } from '../src/utils/loginLimiter.js';
import { fmt, fmtDate, monthStart, num, today } from '../../client/src/modules/wms-trans/sheets/format.js';

const fakeRes = () => { const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };

test('AppError carries message, status and is flagged operational', () => {
  const e = new AppError('Not found.', 404, { id: 1 });
  assert.equal(e.message, 'Not found.'); assert.equal(e.statusCode, 404); assert.equal(e.isOperational, true); assert.deepEqual(e.details, { id: 1 });
  assert.equal(new AppError('x').statusCode, 500);
});

test('response helpers use the { success, message, data } envelope', () => {
  const ok = sendSuccess(fakeRes(), { data: { a: 1 }, message: 'Saved.', status: 201 });
  assert.deepEqual([ok.code, ok.body], [201, { success: true, message: 'Saved.', data: { a: 1 } }]);
  const bad = sendError(fakeRes(), { message: 'Nope.', status: 400 });
  assert.deepEqual([bad.code, bad.body.success], [400, false]);
  assert.equal(sendSuccess(fakeRes()).code, 200);
});

test('secretBox: encrypt/decrypt round-trips and rejects tampering', () => {
  const t = encrypt('Pa55 w0rd ₹');
  assert.notEqual(t, 'Pa55 w0rd ₹'); assert.equal(decrypt(t), 'Pa55 w0rd ₹');
  assert.notEqual(encrypt('same'), encrypt('same'), 'each encryption uses a fresh IV');
  assert.equal(decrypt(''), ''); assert.equal(decrypt('not-base64-!!'), '');
  const raw = Buffer.from(t, 'base64'); raw[raw.length - 1] ^= 1;
  assert.equal(decrypt(raw.toString('base64')), '', 'a modified token must not decrypt');
});

test('loginLimiter: locks after 5 wrong passwords, per user, and a success clears it', () => {
  const ip = 'unit-ip-1'; const now = 1_000_000;
  assert.equal(lockedMinutes(ip, 'alice', now), 0);
  for (let i = 0; i < 4; i += 1) recordFailure(ip, 'alice', now);
  assert.equal(lockedMinutes(ip, 'alice', now), 0, '4 failures: still allowed');
  recordFailure(ip, 'alice', now);
  assert.equal(lockedMinutes(ip, 'alice', now), 15, '5th failure locks for 15 minutes');
  assert.equal(lockedMinutes(ip, 'bob', now), 0, 'other usernames are not affected');
  assert.equal(lockedMinutes(ip, 'alice', now + 16 * 60_000), 0, 'unlocked after the window');
  recordFailure('unit-ip-2', 'carol', now); recordSuccess('unit-ip-2', 'carol');
  for (let i = 0; i < 4; i += 1) recordFailure('unit-ip-2', 'carol', now);
  assert.equal(lockedMinutes('unit-ip-2', 'carol', now), 0, 'success resets the count');
});

test('client format helpers', () => {
  assert.equal(num('12.5'), 12.5); assert.equal(num('abc'), 0); assert.equal(num(null), 0); assert.equal(num(undefined), 0);
  assert.equal(fmtDate('2026-12-15'), '15/12/2026'); assert.equal(fmtDate('2026-12-15T10:00:00Z'), '15/12/2026'); assert.equal(fmtDate(''), ''); assert.equal(fmtDate(null), '');
  assert.equal(fmt(1234567.891), '12,34,567.89', 'Indian digit grouping, max 2 decimals');
  assert.equal(fmt(null), '0'); assert.equal(fmt('x'), '0');
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/); assert.match(monthStart(), /^\d{4}-\d{2}-01$/);
});

// ---- requirements document (PRD/FRD) rules
import { reconcile, TOLERANCE_KG } from '../src/modules/wms/reconcile.js';
import { kmExpenses, acceptedQty, DIESEL_PER_KM, MAINTENANCE_PER_KM } from '../../client/src/modules/wms-trans/sheets/vanMath.js';

test('reconcile: equal weights pass, a real difference is flagged', () => {
  assert.deepEqual(reconcile(1000, [{ materialWeight: 600 }, { materialWeight: 400 }]), { netWeight: 1000, itemsTotal: 1000, difference: 0, mismatch: false });
  const bad = reconcile(1000, [{ materialWeight: 600 }, { materialWeight: 350 }]);
  assert.equal(bad.mismatch, true); assert.equal(bad.difference, -50);
  assert.equal(reconcile(1000, [{ materialWeight: 1000.4 }]).mismatch, false, `within ${TOLERANCE_KG} kg`);
  assert.equal(reconcile(1000, [{ materialWeight: 1000.6 }]).mismatch, true);
  assert.equal(reconcile('x', []).mismatch, false, 'garbage in, no crash');
});

test('van sheet: diesel = km x 15, maintenance = km x 4', () => {
  assert.equal(DIESEL_PER_KM, 15); assert.equal(MAINTENANCE_PER_KM, 4);
  assert.deepEqual(kmExpenses(120), { diesel: 1800, maintenance: 480 });
  assert.deepEqual(kmExpenses(-5), { diesel: 0, maintenance: 0 });
  assert.deepEqual(kmExpenses('abc'), { diesel: 0, maintenance: 0 });
});

test('van sheet: accepted quantity is the lower of party and godown quantity', () => {
  assert.equal(acceptedQty(1000, 950), 950);
  assert.equal(acceptedQty(900, 950), 900);
  assert.equal(acceptedQty('', 950), 950, 'party blank -> godown');
  assert.equal(acceptedQty(800, ''), 800, 'godown blank -> party');
  assert.equal(acceptedQty('', ''), 0);
});
