/**
 * The developer guide's fixes end to end: agent connection, typed weights, sale order limits,
 * bale scans and Zoho posting (against a pretend Books).
 *
 *   node tests/setup-test-db.mjs
 *   node tests/weighbridge.test.mjs          (starts its own server on a _test database)
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { startSimulator } from '../../tools/weighbridge-agent/simulator.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(here, '..');
dotenv.config({ path: path.join(server, '.env') });
process.env.DB_NAME = `${process.env.DB_NAME.replace(/_test$/, '')}_test`; // only ever the test copy
const { pool } = await import('../src/config/db.js');

const PORT = 5198;
const base = `http://127.0.0.1:${PORT}/api`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
let failed = 0;
const t = (name, ok, detail = '') => { if (ok) { passed += 1; } else { failed += 1; console.log(`FAIL  ${name}  ${detail}`); } };

// ---- a pretend Zoho Books ------------------------------------------------
const books = { bills: [], invoices: [] };
const zoho = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const send = (x) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); };
    if (url.pathname.endsWith('/token')) return send({ access_token: 'x', expires_in: 3600 });
    if (url.pathname.endsWith('/contacts')) return send({ contacts: ['vendor', 'customer'].map((type) => ({ contact_id: `C-${type}`, contact_type: type, contact_name: url.searchParams.get('contact_name') })) });
    if (url.pathname.endsWith('/items')) return send({ items: [{ item_id: 'I1', name: url.searchParams.get('name') }] });
    const kind = url.pathname.endsWith('/bills') ? 'bills' : url.pathname.endsWith('/invoices') ? 'invoices' : '';
    if (!kind) return send({ salesorders: [] });
    if (req.method === 'POST') {
      const made = { ...JSON.parse(body), [`${kind.slice(0, -1)}_id`]: `Z${books[kind].length + 1}` };
      books[kind].push(made);
      return send({ [kind.slice(0, -1)]: made });
    }
    const key = kind === 'bills' ? 'bill_number' : 'reference_number';
    return send({ [kind]: books[kind].filter((x) => x[key] === url.searchParams.get(key)) });
  });
});
await new Promise((r) => zoho.listen(5197, '127.0.0.1', r));

const env = {
  ...process.env, PORT: String(PORT), NODE_ENV: 'production', WEIGHBRIDGE_ALLOW_SIMULATED: 'true', WEIGHBRIDGE_AGENTS: '',
  WEIGHBRIDGE_PHOTO_DIR: path.join(os.tmpdir(), 'wms-photo-test'),
  ZOHO_CLIENT_ID: 'id', ZOHO_CLIENT_SECRET: 's', ZOHO_REFRESH_TOKEN: 'r', ZOHO_ORGANIZATION_ID: 'o', ZOHO_SYNC_MINUTES: '0',
  ZOHO_API_DOMAIN: 'http://127.0.0.1:5197', ZOHO_ACCOUNTS_DOMAIN: 'http://127.0.0.1:5197', ZOHO_POSTING_ENABLED: 'true',
};
const api = spawn(process.execPath, ['src/server.js'], { cwd: server, env, stdio: 'ignore' });
const kids = [api];
let sim;

const call = async (method, url, body, token) => {
  const r = await fetch(base + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = r.headers.get('content-type')?.includes('json') ? await r.json() : {};
  return { s: r.status, m: j.message || '', d: j.data };
};
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

try {
  for (let i = 0; i < 60; i += 1) { try { await fetch(base); break; } catch { await wait(250); } }

  const PW = 'BridgeTest#2026';
  const hash = await bcrypt.hash(PW, 10);
  for (const [name, code] of [['w_admin', 'admin'], ['w_super', 'supervisor']]) {
    await pool.query('DELETE FROM users WHERE username = ?', [name]);
    await pool.query('INSERT INTO users (username, password_hash, name, role_id, is_active) SELECT ?, ?, ?, id, 1 FROM roles WHERE code = ?', [name, hash, name, code]);
  }
  const login = async (u) => (await call('POST', '/auth/login', { username: u, password: PW })).d?.token;
  const admin = await login('w_admin');
  const sup = await login('w_super');
  await call('POST', '/wms-trans/user-master', { userName: 'w_loc', password: PW, locationId: 2, status: 'Active' }, admin);
  const loc = await login('w_loc'); // a godown person at Madhavaram (MV)

  const [[item]] = await pool.query('SELECT name FROM wms_items ORDER BY id LIMIT 1');
  const [[partner]] = await pool.query("SELECT id, party_name AS name FROM wms_business_partners WHERE status = 'Active' AND party_type = 'Customer' LIMIT 1");
  let vehicle = 0;
  const bill = (extra) => ({ vehicleNumber: `TN01WB${String(vehicle += 1).padStart(4, '0')}`, transactionType: 'Purchase', locationType: 'Outside', partnerId: partner.id, weighbridge: 'Weighment One', items: [{ materialName: item.name, rateAdjust: 2 }], allowShortage: true, ...extra });

  // ---- F1: typed weights --------------------------------------------------
  t('admin may type a weight', (await call('POST', '/wms/weighments', bill({ grossWeight: 5000, tareWeight: 2000 }), admin)).s === 201);
  const typed = await call('POST', '/wms/weighments', bill({ grossWeight: 5000, tareWeight: 2000 }), sup);
  t('a supervisor cannot type a weight', typed.s === 403, `${typed.s} ${typed.m}`);

  const readPair = async (token, station, who) => {
    const q = (leg, extra) => `/wms/weighbridge/reading?bridge=Weighment%20One&leg=${leg}&token=${token}&station=${station}&${extra}`;
    const g = await call('GET', q('Load', 'above=0'), undefined, who);
    const e = await call('GET', q('Empty', `below=${g.d?.weight}`), undefined, who);
    return { gross: g.d?.weight, tare: e.d?.weight, g, e };
  };
  let token = newToken();
  let w = await readPair(token, '', sup);
  const changed = await call('POST', '/wms/weighments', bill({ grossWeight: w.gross + 100, tareWeight: w.tare, photoToken: token }), sup);
  t('a changed weight is refused', changed.s === 403, `${changed.s} ${changed.m}`);
  const read = await call('POST', '/wms/weighments', bill({ grossWeight: w.gross, tareWeight: w.tare, photoToken: token }), sup);
  t('a weight that was read is saved', read.s === 201, `${read.s} ${read.m}`);
  t('F6: a simulated bill is marked TEST', read.d?.isTest === true && read.d?.grossSource === 'simulated');
  const again = await call('POST', '/wms/weighments', bill({ grossWeight: w.gross, tareWeight: w.tare, photoToken: token }), sup);
  t('a reading cannot be used for a second bill', again.s === 403, `${again.s}`);

  // ---- the agent connection ------------------------------------------------
  const { hashKey } = await import('../src/modules/wms/agent-hub.service.js');
  sim = startSimulator({ scalePort: 4395, cameraPort: 8395, controlPort: 0, weight: 9000 });
  const add = async (station, location, key) => {
    await pool.query("INSERT INTO wms_weighbridge_agents (station, location_id, bridge, key_hash) VALUES (?, ?, 'Weighment One', ?)", [station, location, hashKey(key)]);
    const agent = spawn(process.execPath, [path.resolve(server, '../tools/weighbridge-agent/agent.js'), '--tcp', '127.0.0.1:4395', '--port', String(9395 + kids.length),
      '--server', `http://127.0.0.1:${PORT}`, '--key', key, '--cameras', 'http://cam:p%40ss@127.0.0.1:8395/1.jpg,http://cam:wrong@127.0.0.1:8395/2.jpg'], { stdio: 'ignore' });
    kids.push(agent);
  };
  await pool.query('DELETE FROM wms_weighbridge_agents');
  await add('PCBH', 10, 'key-bh');
  await add('PCMV', 2, 'key-mv');
  await wait(2500);

  const list = (await call('GET', '/wms/weighbridge/stations', undefined, admin)).d;
  t('both PCs are connected', list?.length === 2 && list.every((s) => s.connected), JSON.stringify(list));
  t('a godown person sees only their PC', (await call('GET', '/wms/weighbridge/stations', undefined, loc)).d?.map((s) => s.station).join() === 'PCMV');
  const none = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20One', undefined, admin);
  t('two PCs and none chosen: asked to choose', none.s === 400, `${none.s} ${none.m}`);
  const theirs = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH', undefined, loc);
  t("another godown's scale is refused", theirs.s === 403, `${theirs.s} ${theirs.m}`);
  const two = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20Two', undefined, admin);
  t('a bridge with no registered scale is not simulated', two.s === 503, `${two.s} ${two.m}`);
  const live = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH', undefined, admin);
  t('the weight comes down the agent link', live.d?.weight === 9000 && live.d?.simulated === false, JSON.stringify(live));

  token = newToken();
  const shot = await call('POST', `/wms/weighbridge/capture?bridge=Weighment%20One&station=PCBH&leg=Load&token=${token}`, undefined, admin);
  t('one photo taken, the camera with a wrong password named', shot.d?.taken?.length === 1 && shot.d?.failed?.[0]?.camera === 2, JSON.stringify(shot.d));
  t('camera count comes from the agent', (await call('GET', '/wms/weighbridge/cameras?bridge=Weighment%20One&station=PCBH', undefined, admin)).d?.count === 2);

  sim.state.moving = true;
  await wait(600);
  const moving = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH', undefined, admin);
  t('a moving lorry is refused', moving.s === 503, `${moving.s} ${moving.m}`);
  sim.state.moving = false;
  await wait(600);

  token = newToken();
  sim.state.weight = 9000;
  const load = (await call('GET', `/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH&leg=Load&token=${token}`, undefined, sup)).d?.weight;
  sim.state.weight = 3000;
  await wait(600);
  const empty = (await call('GET', `/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH&leg=Empty&token=${token}`, undefined, sup)).d?.weight;
  const real = await call('POST', '/wms/weighments', bill({ grossWeight: load, tareWeight: empty, photoToken: token }), sup);
  t('a bill from a real scale is not TEST', real.s === 201 && real.d?.isTest === false && real.d?.grossSource === 'read', `${real.s} ${real.m}`);

  await pool.query("UPDATE wms_weighbridge_agents SET is_active = 0 WHERE station = 'PCBH'");
  await wait(11_000);
  const off = await call('GET', '/wms/weighbridge/reading?bridge=Weighment%20One&station=PCBH', undefined, admin);
  t('a switched-off key is dropped', off.s === 503, `${off.s} ${off.m}`);

  // ---- F2, F3: the sale order --------------------------------------------------
  const order = await call('POST', '/wms/sale-orders', { partnerId: partner.id, orderDate: new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10), items: [{ materialName: item.name, qty: 500 }] }, admin);
  t('sale order raised', order.s === 201, `${order.s} ${order.m}`);
  const orderId = order.d?.id;
  const sell = (kg) => call('POST', '/wms/weighments', bill({ saleOrderId: orderId, grossWeight: 1000 + kg, tareWeight: 1000 }), admin);
  const balance = async () => (await call('GET', '/wms/sale-orders', undefined, admin)).d?.find((o) => o.id === orderId)?.items[0];
  t('900 on a 500 order is refused', (await sell(900)).s === 409);
  const first = await sell(300);
  t('300 of 500 is saved', first.s === 201, `${first.s} ${first.m}`);
  t('the order stays open with 200 left', (await balance())?.balance === 200);
  const both = await Promise.all([sell(150), sell(150)]);
  t('a part delivered order cannot be deleted', (await call('DELETE', `/wms/sale-orders/${orderId}`, undefined, admin)).s === 409);
  t('two sales at once cannot pass the limit', both.filter((r) => r.s === 201).length === 1, both.map((r) => r.s).join());
  t('the last 50 closes the order', (await sell(50)).s === 201 && !(await balance()));
  await call('DELETE', `/wms/weighments/${first.d?.id}?force=1`, undefined, admin);
  t('deleting a sale gives its quantity back', (await balance())?.balance === 300);

  // ---- N1: bale QR -----------------------------------------------------------------
  // the sticker's material must be one of the Item Master materials, named "<code>-<NAME>"
  const [[anItem]] = await pool.query("SELECT name FROM wms_items WHERE name LIKE '%-%' ORDER BY id LIMIT 1");
  const matId = String(anItem.name).split('-')[0];
  const code = (no, machine = 'ATMVM02', mat = matId, when = '30-12-202610:15', wt = '452.50') =>
    `${no.padEnd(5)}${mat.padEnd(5)}${wt.padEnd(8)}${machine}${when}`;
  t('an unknown machine is refused', (await call('POST', '/wms/bales', { code: code('1'), locationId: 2 }, admin)).s === 400);
  await call('POST', '/wms/bales/machines', { machineCode: 'ATMVM02', locationId: 2 }, admin);
  const scanned = await call('POST', '/wms/bales', { code: code('1') }, loc);
  t('a bale is scanned', scanned.s === 201 && scanned.d?.weight === 452.5, `${scanned.s} ${scanned.m}`);
  t('the same bale is refused', (await call('POST', '/wms/bales', { code: code('1') }, loc)).s === 409);
  t('a bale of another godown is refused', (await call('POST', '/wms/bales', { code: code('2'), locationId: 10 }, admin)).s === 409);
  t('a short code is refused', (await call('POST', '/wms/bales', { code: '123' }, loc)).s === 400);
  t('an impossible date is refused', (await call('POST', '/wms/bales', { code: code('3', 'ATMVM02', matId, '31-02-202610:15') }, loc)).s === 400);
  t('an impossible time is refused', (await call('POST', '/wms/bales', { code: code('4', 'ATMVM02', matId, '30-12-202699:99') }, loc)).s === 400);
  t('a bale dated ahead is refused', (await call('POST', '/wms/bales', { code: code('5', 'ATMVM02', matId, '30-12-209910:15') }, loc)).s === 400);
  t('a material not in the master is refused', (await call('POST', '/wms/bales', { code: code('6', 'ATMVM02', 'ZZZZZ') }, loc)).s === 400);
  t('a weight of 1e5 is refused, not read as 100000', (await call('POST', '/wms/bales', { code: code('7', 'ATMVM02', matId, '30-12-202610:15', '1e5') }, loc)).s === 400);
  t('a weight of 0x10 is refused, not read as 16', (await call('POST', '/wms/bales', { code: code('8', 'ATMVM02', matId, '30-12-202610:15', '0x10') }, loc)).s === 400);
  // a sticker scanned by mistake can be removed, and only then scanned again
  const toUndo = await call('POST', '/wms/bales', { code: code('9') }, loc);
  t('a bale is scanned before the undo', toUndo.s === 201, `${toUndo.s} ${toUndo.m}`);
  t('a godown person cannot undo a scan', (await call('DELETE', `/wms/bales/${toUndo.d?.id}`, undefined, loc)).s === 403);
  t('a scan can be undone', (await call('DELETE', `/wms/bales/${toUndo.d?.id}`, undefined, admin)).s === 200);
  t('the sticker can be scanned again after the undo', (await call('POST', '/wms/bales', { code: code('9') }, loc)).s === 201);
  t('undoing a scan that is not there is a 404', (await call('DELETE', '/wms/bales/999999', undefined, admin)).s === 404);

  // ---- N2: Zoho Books --------------------------------------------------------------
  const id = real.d?.id;
  t('only the admin sees postings', (await call('GET', '/zoho/postings', undefined, sup)).s === 403);
  t('an unconfirmed bill is not posted', (await call('POST', `/zoho/postings/${id}`, undefined, admin)).s === 409);
  await call('PATCH', `/wms/weighments/${id}/confirm`, undefined, admin);
  const posted = await call('POST', `/zoho/postings/${id}`, undefined, admin);
  t('a confirmed purchase becomes a Bill', posted.s === 200 && posted.d?.kind === 'bill' && books.bills.length === 1, `${posted.s} ${posted.m}`);
  t('it is not posted twice', (await call('POST', `/zoho/postings/${id}`, undefined, admin)).s === 409 && books.bills.length === 1);
  await pool.query("UPDATE wms_zoho_postings SET status = 'failed' WHERE weighment_id = ?", [id]);
  const retried = await call('POST', `/zoho/postings/${id}`, undefined, admin);
  t('a retry after a lost answer finds the Bill instead of making another', retried.s === 200 && books.bills.length === 1, `${retried.s} ${retried.m}`);
  await call('PATCH', `/wms/weighments/${read.d?.id}/confirm`, undefined, admin);
  t('a TEST bill is never posted', (await call('POST', `/zoho/postings/${read.d?.id}`, undefined, admin)).s === 409);
} catch (e) {
  failed += 1;
  console.log(`FAIL  stopped: ${e.stack}`);
} finally {
  for (const k of kids) k.kill();
  sim?.stop();
  zoho.close();
  zoho.closeAllConnections();
  await pool.query('DELETE FROM wms_weighbridge_agents').catch(() => {});
  await pool.end();
}
console.log(`==== ${passed}/${passed + failed} passed, ${failed} failed ====`);
process.exitCode = failed ? 1 : 0;
