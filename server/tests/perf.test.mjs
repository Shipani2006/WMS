import 'dotenv/config'; // run from the server folder: npm run test:perf
const base = 'http://localhost:5100/api';
const login = await (await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }) })).json();
const H = { Authorization: 'Bearer ' + (login.data.token || login.data.accessToken) };
const today = new Date().toISOString().slice(0, 10);
const eps = [
  '/wms-trans/dashboard', '/wms/options',  '/wms/load-sheets', '/wms/van/orders', '/wms/stock/loose?asOf=' + today, '/wms/stock/bale?asOf=' + today,
  '/wms-trans/reports/bills?from=2026-12-01&to=2026-12-16', '/wms-trans/reports/bills?from=2026-01-01&to=2026-12-31', '/wms-trans/reports/stock', '/wms-trans/reports/bale-conversions?from=2026-01-01&to=2026-12-31', '/wms-trans/reports/partywise?from=2026-01-01&to=2026-12-31',
  '/wms-trans/business-partners', '/wms/partners?kind=customer&q=a', '/wms/conversions', '/audit-logs',
];
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
async function hit(p) { const t = performance.now(); const r = await fetch(base + p, { headers: H }); const b = await r.arrayBuffer(); return { ms: performance.now() - t, s: r.status, kb: b.byteLength / 1024 }; }
console.log('endpoint'.padEnd(66), 'status  size   1-user p50/p95 ms   |  25 concurrent p50/p95/max ms, errors');
for (const p of eps) {
  const one = []; let st = 0; let kb = 0;
  for (let i = 0; i < 10; i++) { const r = await hit(p); one.push(r.ms); st = r.s; kb = r.kb; }
  const conc = []; let err = 0;
  for (let round = 0; round < 3; round++) { const rs = await Promise.all(Array.from({ length: 25 }, () => hit(p))); rs.forEach((r) => { conc.push(r.ms); if (r.s >= 400) err++; }); }
  console.log(p.slice(0, 64).padEnd(66), String(st).padEnd(6), (kb.toFixed(0) + 'KB').padEnd(7), `${pct(one, 0.5).toFixed(0)}/${pct(one, 0.95).toFixed(0)}`.padEnd(18), '|', `${pct(conc, 0.5).toFixed(0)}/${pct(conc, 0.95).toFixed(0)}/${Math.max(...conc).toFixed(0)}`, 'err=' + err);
}
// login throughput (bcrypt is CPU heavy)
const t0 = performance.now(); const rs = await Promise.all(Array.from({ length: 10 }, () => fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }) }).then((r) => r.status)));
console.log('10 parallel logins:', ((performance.now() - t0)).toFixed(0), 'ms, statuses', [...new Set(rs)].join(','));
// sustained: 20 s of mixed traffic, 20 workers
let n = 0; let bad = 0; const lat = []; const end = Date.now() + 20000;
await Promise.all(Array.from({ length: 20 }, async () => { while (Date.now() < end) { const r = await hit(eps[n++ % eps.length]); lat.push(r.ms); if (r.s >= 500) bad++; } }));
console.log(`sustained 20s x 20 workers: ${lat.length} req (${(lat.length / 20).toFixed(0)} req/s), p50 ${pct(lat, 0.5).toFixed(0)} ms, p95 ${pct(lat, 0.95).toFixed(0)} ms, max ${Math.max(...lat).toFixed(0)} ms, 5xx=${bad}`);
const m = process.memoryUsage(); console.log('client process rss MB', (m.rss / 1048576).toFixed(0));
