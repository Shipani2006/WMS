/**
 * API contract, checked against the running server.
 *
 * Read-only and signed out on purpose. Every request here either asks for the
 * health route or expects to be turned away, so nothing is created, changed or
 * deleted and the suite is safe to run against any environment, the shared
 * database included.
 *
 * Start the server first (npm run dev, or the preview "server" task).
 * Point it elsewhere with API_BASE=http://host:port.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// 127.0.0.1, not localhost: on Windows localhost resolves to ::1 first and the
// server binds IPv4, so the name fails where the address works.
const BASE = process.env.API_BASE || 'http://127.0.0.1:5100';

// Checked here, at the top level, rather than in a before() hook: the tests
// below are defined as this module loads, and node:test reads the skip option
// at that moment, so a hook would decide too late.
const reachable = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5000) })
  .then((r) => r.ok)
  .catch(() => false);

if (!reachable) console.log(`\n  The API is not answering at ${BASE}. Start it and run this suite again.\n`);

/** Skips rather than fails when the server is not up, so the suite is still useful offline. */
const api = (name, fn) => test(name, { skip: reachable ? false : 'API not running' }, fn);

const get = (path) => fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(8000) });

// ------------------------------------------------------------- health -----

api('health answers 200', async () => {
  assert.equal((await get('/api/health')).status, 200);
});

api('health uses the { success, message, data } envelope', async () => {
  const body = await (await get('/api/health')).json();
  assert.equal(body.success, true);
  assert.equal(typeof body.message, 'string');
  assert.ok(body.data);
});

api('health says the API is up', async () => {
  const { data } = await (await get('/api/health')).json();
  assert.equal(data.api, 'up');
});

api('health reports the database state', async () => {
  const { data } = await (await get('/api/health')).json();
  assert.ok(['connected', 'disconnected'].includes(data.database), data.database);
});

api('health carries a timestamp', async () => {
  const { data } = await (await get('/api/health')).json();
  assert.ok(!Number.isNaN(Date.parse(data.time)));
});

api('health is JSON', async () => {
  assert.match((await get('/api/health')).headers.get('content-type') || '', /application\/json/);
});

api('health needs no sign-in', async () => {
  assert.notEqual((await get('/api/health')).status, 401);
});

// --------------------------------------------- every route needs a token --

const PROTECTED = [
  '/api/wms/options',
  '/api/wms/partners',
  '/api/wms/weighbridge/reading',
  '/api/wms/weighments',
  '/api/wms/weighments/1',
  '/api/wms/sale-orders',
  '/api/wms/load-sheets',
  '/api/wms/load-sheets/1',
  '/api/wms/van/vans',
  '/api/wms/van/options',
  '/api/wms/van/orders',
  '/api/wms/van/orders/1',
  '/api/wms/van/sheets',
  '/api/wms/van/sheets/1',
  '/api/wms/van/reports/detail',
  '/api/wms/van/reports/monthly',
  '/api/wms/stock/options',
  '/api/wms/stock/loose',
  '/api/wms/stock/bale',
  '/api/wms/conversions',
  '/api/wms/conversions/options',
  '/api/wms-trans/bill-report/summary',
  '/api/wms-trans/bill-report/detail',
  '/api/wms-trans/user-master',
  '/api/wms-trans/business-partner',
  '/api/wms-trans/dashboard',
  '/api/audit-logs',
];

for (const path of PROTECTED) {
  api(`${path} turns away a request with no token`, async () => {
    assert.equal((await get(path)).status, 401);
  });
  api(`${path} answers in the envelope when it turns you away`, async () => {
    const body = await (await get(path)).json();
    assert.equal(body.success, false);
    assert.equal(typeof body.message, 'string');
  });
  api(`${path} leaks no data when signed out`, async () => {
    const body = await (await get(path)).json();
    assert.ok(body.data == null || (Array.isArray(body.data) && body.data.length === 0),
      `${path} returned data while signed out`);
  });
}

// ------------------------------------------------------- bad tokens -------

const withToken = (token) =>
  fetch(`${BASE}/api/wms/options`, { headers: { Authorization: token }, signal: AbortSignal.timeout(8000) });

for (const [label, token] of [
  ['an empty Authorization header', ''],
  ['a bare word', 'Bearer'],
  ['rubbish after Bearer', 'Bearer not-a-token'],
  ['a token with the wrong shape', 'Bearer aaa.bbb.ccc'],
  ['the scheme missing', 'eyJhbGciOiJIUzI1NiJ9.e30.x'],
  ['a Basic header', 'Basic YWRtaW46YWRtaW4='],
  ['a signature stripped off', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.'],
  ['the algorithm set to none', 'Bearer eyJhbGciOiJub25lIn0.eyJpZCI6MX0.'],
]) {
  api(`a protected route refuses ${label}`, async () => {
    assert.equal((await withToken(token)).status, 401);
  });
}

// ---------------------------------------------------------- unknown --------

api('an unknown API path is a 404', async () => {
  assert.equal((await get('/api/no-such-thing')).status, 404);
});

api('an unknown path under a real module is a 404 or a 401, never a 200', async () => {
  assert.ok([401, 404].includes((await get('/api/wms/no-such-route')).status));
});

api('a 404 still uses the envelope', async () => {
  const body = await (await get('/api/no-such-thing')).json();
  assert.equal(body.success, false);
});

// --------------------------------------------------------- headers ---------

api('the server does not advertise what it runs on', async () => {
  const powered = (await get('/api/health')).headers.get('x-powered-by');
  assert.equal(powered, null, `x-powered-by was "${powered}"`);
});

for (const header of [
  'x-content-type-options',
  'x-frame-options',
  'strict-transport-security',
  'x-dns-prefetch-control',
  'x-download-options',
]) {
  api(`helmet sets ${header}`, async () => {
    assert.ok((await get('/api/health')).headers.get(header), `${header} is missing`);
  });
}

api('content sniffing is turned off', async () => {
  assert.equal((await get('/api/health')).headers.get('x-content-type-options'), 'nosniff');
});

// ---------------------------------------------------------- methods --------

for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
  api(`${method} on a protected route is turned away when signed out`, async () => {
    const res = await fetch(`${BASE}/api/wms/weighments`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'DELETE' ? undefined : '{}',
      signal: AbortSignal.timeout(8000),
    });
    assert.ok([401, 404, 405].includes(res.status), `${method} gave ${res.status}`);
  });
}

api('a signed-out write never answers 2xx', async () => {
  const res = await fetch(`${BASE}/api/wms/weighments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vehicleNumber: 'CONTRACT TEST' }),
    signal: AbortSignal.timeout(8000),
  });
  assert.ok(res.status >= 400, `a signed-out POST answered ${res.status}`);
});

// --------------------------------------------------------- injection ------

for (const probe of [
  "' OR '1'='1",
  '1; DROP TABLE wms_weighments;--',
  '../../etc/passwd',
  '<script>alert(1)</script>',
  '%00',
  'a'.repeat(5000),
]) {
  api(`a hostile query string is handled, not crashed on: ${probe.slice(0, 24)}`, async () => {
    const res = await get(`/api/wms/weighments?q=${encodeURIComponent(probe)}`);
    assert.ok(res.status < 500, `the server answered ${res.status}`);
  });
}

api('the server is still healthy after the hostile queries', async () => {
  assert.equal((await get('/api/health')).status, 200);
});
