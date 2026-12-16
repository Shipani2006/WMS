import 'dotenv/config'; // run from the server folder: npm run test:security
import crypto from 'node:crypto';
const base = 'http://localhost:5100/api';
const res = [];
const t = (n, c, d = '') => { res.push(c); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + d)); };
const call = async (m, p, body, h = {}, raw) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: raw ?? (body ? JSON.stringify(body) : undefined) }); const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch { /* not json */ } return { s: r.status, j, txt, headers: r.headers }; };
const lg = await call('POST', '/auth/login', { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
const token = lg.j.data.token || lg.j.data.accessToken; const A = { Authorization: 'Bearer ' + token };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const [hd, pl] = token.split('.'); const payload = JSON.parse(Buffer.from(pl, 'base64url').toString());

// --- authentication / token handling
t('Tampered signature rejected', (await call('GET', '/auth/me', null, { Authorization: 'Bearer ' + token.slice(0, -4) + 'AAAA' })).s === 401);
t('alg=none token rejected', (await call('GET', '/auth/me', null, { Authorization: 'Bearer ' + b64({ alg: 'none', typ: 'JWT' }) + '.' + b64(payload) + '.' })).s === 401);
const forged = crypto.createHmac('sha256', 'guess-secret').update(hd + '.' + b64({ ...payload, role: 'admin' })).digest('base64url');
t('Token signed with a guessed secret rejected', (await call('GET', '/auth/me', null, { Authorization: 'Bearer ' + hd + '.' + b64({ ...payload, role: 'admin' }) + '.' + forged })).s === 401);
t('Expired token rejected', (await call('GET', '/auth/me', null, { Authorization: 'Bearer ' + hd + '.' + b64({ ...payload, exp: 1000 }) + '.' + pl.slice(0, 5) })).s === 401);
t('Garbage Authorization header rejected', (await call('GET', '/auth/me', null, { Authorization: 'Bearer ' })).s === 401 && (await call('GET', '/auth/me', null, { Authorization: 'Basic abc' })).s === 401);
t('Token in query string is not accepted', (await call('GET', '/auth/me?token=' + token)).s === 401);
const u1 = await call('POST', '/auth/login', { username: 'admin', password: 'zzz' }); const u2 = await call('POST', '/auth/login', { username: 'no-such-user-xyz', password: 'zzz' });
t('Login error does not reveal whether the user exists', u1.j.message === u2.j.message && u1.s === u2.s, u1.j.message + ' / ' + u2.j.message);
let limited = false; for (let i = 0; i < 12; i++) { const r = await call('POST', '/auth/login', { username: 'rate-limit-probe', password: 'bad' + i }); if (r.s === 429) limited = true; }
t('Brute-force login is rate limited (429)', limited);
const me = await call('GET', '/auth/me', null, A);
t('/auth/me never returns password hash', !/password/i.test(me.txt), me.txt.slice(0, 120));
t('Login response never returns password hash', !/password_hash|\$2[aby]\$/.test(lg.txt));

// --- injection / malformed input
const inj = ["' OR '1'='1", "'; DROP TABLE users;--", '" OR 1=1 --', '%27%20OR%201=1', '\\', '%', '_', '<script>alert(1)</script>'];
let bad5 = [];
for (const q of inj) for (const p of [`/wms/weighments?q=${encodeURIComponent(q)}`, `/wms/partners?kind=customer&q=${encodeURIComponent(q)}`, `/wms/load-sheets?q=${encodeURIComponent(q)}`, `/wms-trans/business-partners?q=${encodeURIComponent(q)}`, `/wms-trans/reports/bills?from=${encodeURIComponent(q)}&to=2026-12-31`, `/wms/stock/loose?asOf=${encodeURIComponent(q)}`, `/audit-logs?q=${encodeURIComponent(q)}`]) {
  const r = await call('GET', p, null, A); if (r.s >= 500) bad5.push(r.s + ' ' + p.slice(0, 60));
}
t('SQL-injection style input never causes a 5xx', bad5.length === 0, bad5.slice(0, 4).join(' | '));
const users = await call('GET', '/auth/me', null, A); t('users table still intact after injection attempts', users.s === 200);
const oneEq1 = await call('GET', `/wms/partners?kind=customer&q=${encodeURIComponent("' OR '1'='1")}`, null, A);
t("Injection string returns no data (treated as plain text)", Array.isArray(oneEq1.j.data) && oneEq1.j.data.length === 0, JSON.stringify(oneEq1.j.data)?.slice(0, 80));
t('Malformed JSON body -> 400 (not 500)', (await call('POST', '/wms/weighments', null, A, '{bad json')).s === 400);
t('Oversized body rejected (413)', (await call('POST', '/wms/weighments', { remarks: 'x'.repeat(3_000_000) }, A)).s === 413);
t('Wrong types do not crash (400/404/422, not 5xx)', (await call('POST', '/wms/weighments', { vehicleNumber: { $ne: 1 }, items: 'x', grossWeight: 'abc' }, A)).s < 500);
t('Array / object instead of id is not a 5xx', (await call('GET', '/wms/weighments/1%20OR%201=1', null, A)).s === 404 && (await call('GET', '/wms/weighments/99999999999999999999', null, A)).s < 500);
t('Negative / huge numbers rejected, not 5xx', (await call('POST', '/wms/conversions', { toMaterial: '1100-LOCAL BOX BALE', items: [{ materialName: '1001-LOCAL BOX', weight: -5 }] }, A)).s === 400 && (await call('POST', '/wms/conversions', { toMaterial: '1100-LOCAL BOX BALE', items: [{ materialName: '1001-LOCAL BOX', weight: 1e30 }], allowShortage: false }, A)).s < 500);

// --- access control
for (const p of ['/wms-trans/user-master', '/audit-logs', '/wms/options']) t(`No auth -> 401: ${p}`, (await call('GET', p)).s === 401);
t('Unknown API route -> 404 JSON, no stack trace', await (async () => { const r = await call('GET', '/nope/not-here', null, A); return r.s === 404 && !/at .*\.js:\d+/.test(r.txt); })());
const e500 = await call('GET', '/wms-trans/reports/bills?from=2026-13-45&to=zzz', null, A);
t('Error responses never leak stack traces / SQL', !/at .*\.js:\d+|sqlMessage|SELECT |ER_/.test(e500.txt), e500.txt.slice(0, 120));
const um = await call('GET', '/wms-trans/user-master', null, A);
const plain = JSON.stringify(um.j.data || '').match(/"(password|visiblePassword|plainPassword)":"[^"]+"/);
t('User Master API does not expose plain-text passwords', !plain, plain ? plain[0].replace(/:"[^"]+"/, ':"…"') + ' (visible passwords are returned)' : '');

// --- transport / headers
const h = (await fetch(base + '/health')).headers;
for (const k of ['x-content-type-options', 'x-frame-options', 'content-security-policy', 'strict-transport-security', 'referrer-policy']) t(`Security header ${k}`, !!h.get(k));
t('X-Powered-By hidden', !h.get('x-powered-by'));
const pre = await fetch(base + '/auth/login', { method: 'OPTIONS', headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' } });
t('CORS does not allow a foreign origin', pre.headers.get('access-control-allow-origin') !== 'http://evil.example' && pre.headers.get('access-control-allow-origin') !== '*', pre.headers.get('access-control-allow-origin'));
const secret = process.env.JWT_SECRET || ''; t('JWT secret is long (>= 32 chars)', secret.length >= 32, secret.length);
const pwd = await fetch('http://localhost:5174/.env'); const pj = await pwd.text(); t('Dev server does not serve .env', !/JWT_SECRET|DB_PASSWORD/.test(pj));
const sm = await fetch('http://localhost:5100/.env'); t('API does not serve .env', sm.status === 404 || !/JWT_SECRET/.test(await sm.text()));
console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
if (res.some((x) => !x)) process.exitCode = 1;
