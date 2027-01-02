/**
 * /api/v1 is a promise to another team: once their app ships against it, a path is not
 * moved and a field is not renamed. These are the cases that hold us to it, written
 * around the first app to use it - a bale conversion app on a phone.
 *
 *   node tests/setup-test-db.mjs
 *   node tests/v1.test.mjs                   (starts its own server on a _test database)
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(here, '..');
dotenv.config({ path: path.join(server, '.env') });
process.env.DB_NAME = `${process.env.DB_NAME.replace(/_test$/, '')}_test`; // only ever the test copy
const { pool } = await import('../src/config/db.js');

const PORT = 5196;
const base = `http://127.0.0.1:${PORT}/api`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
const t = (name, ok, detail = '') => {
  if (ok) pass += 1; else fail += 1;
  console.log(`${ok ? 'PASS ' : 'FAIL '}${name}${ok ? '' : `  -> ${detail}`}`);
};

const env = { ...process.env, PORT: String(PORT), WEIGHBRIDGE_ALLOW_SIMULATED: 'true', WEIGHBRIDGE_AGENTS: '' };
const api = spawn(process.execPath, ['src/server.js'], { cwd: server, env, stdio: 'ignore' });

/** A key the way the admin script makes one: only its hash is stored. */
async function mintKey(name, locationId, scopes) {
  const secret = `wmsk_${crypto.randomBytes(20).toString('hex')}`;
  const hash = crypto.createHash('sha256').update(secret).digest('hex');
  await pool.query('DELETE FROM wms_api_clients WHERE name = ?', [name]);
  await pool.query(
    'INSERT INTO wms_api_clients (name, key_prefix, key_hash, location_id, scopes) VALUES (?, ?, ?, ?, ?)',
    [name, secret.slice(0, 8), hash, locationId, scopes]
  );
  return secret;
}

const idem = () => `t-${crypto.randomBytes(8).toString('hex')}`;

try {
  for (let i = 0; i < 60; i += 1) { try { await fetch(base); break; } catch { await wait(250); } }

  const FULL = 'masters.READ,stock.READ,conversions.READ,conversions.CREATE,conversions.DELETE,bales.READ,bales.CREATE,bales.DELETE';
  const key = await mintKey('v1 test - conversion app', 10, FULL);
  const readOnly = await mintKey('v1 test - read only', 10, 'masters.READ,stock.READ,conversions.READ');
  const otherGodown = await mintKey('v1 test - Madhavaram', 2, FULL);

  const call = async (method, p, body, { k = key, extra = {} } = {}) => {
    const r = await fetch(`${base}/v1${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(k ? { 'X-API-Key': k } : {}), ...extra },
      body: body ? JSON.stringify(body) : undefined,
    });
    let j = null; try { j = await r.json(); } catch { /* not json */ }
    return { s: r.status, d: j?.data, m: j?.message };
  };

  // ---- the key itself -------------------------------------------------------------
  t('no key is refused', (await call('GET', '/whoami', undefined, { k: '' })).s === 401);
  t('a wrong key is refused', (await call('GET', '/whoami', undefined, { k: 'wmsk_nope' })).s === 401);
  const who = await call('GET', '/whoami');
  t('whoami names the godown and the scopes', who.d?.locationId === 10 && who.d?.scopes?.includes('conversions.CREATE'), JSON.stringify(who.d));

  // ---- what the two boxes of the screen need --------------------------------------
  const opt = await call('GET', '/conversions/options');
  t('conversion options answer', opt.s === 200, `${opt.s} ${opt.m}`);
  t('it offers what is on the floor', Array.isArray(opt.d?.fromMaterials), JSON.stringify(opt.d)?.slice(0, 120));
  t('it offers the bale materials', (opt.d?.toMaterials || []).length > 0);
  t('nothing with no stock is offered', (opt.d?.fromMaterials || []).every((f) => f.available > 0));
  t('"options" is not read as a bill number', opt.d?.toMaterials !== undefined);

  const from = (opt.d.fromMaterials || []).find((f) => f.available > 300);
  t('the test godown has stock to convert', !!from, JSON.stringify(opt.d.fromMaterials?.slice(0, 3)));
  const body = (w) => ({ toMaterial: opt.d.toMaterials[0], items: [{ materialName: from.materialName, weight: w }] });

  // ---- recording one --------------------------------------------------------------
  t('a create without a scope is refused', (await call('POST', '/conversions', body(10), { k: readOnly, extra: { 'Idempotency-Key': idem() } })).s === 403);
  t('no Idempotency-Key is refused', (await call('POST', '/conversions', body(10))).s === 400);

  const k1 = idem();
  const made = await call('POST', '/conversions', body(100), { extra: { 'Idempotency-Key': k1 } });
  t('a conversion is recorded', made.s === 201 && !!made.d?.item?.billNo, `${made.s} ${made.m}`);
  t('its bill number is this godown\'s ASM series', /^BH\/ASM\/\d{4}\/\d{4}$/.test(made.d?.item?.billNo || ''), made.d?.item?.billNo);

  const again = await call('POST', '/conversions', body(100), { extra: { 'Idempotency-Key': k1 } });
  t('the same key replays the same bill', again.d?.item?.billNo === made.d?.item?.billNo, `${made.d?.item?.billNo} vs ${again.d?.item?.billNo}`);
  t('the same key with a different body is refused', (await call('POST', '/conversions', body(120), { extra: { 'Idempotency-Key': k1 } })).s === 409);

  // ---- it reaches this application ------------------------------------------------
  const list = await call('GET', '/conversions');
  t('it shows in the list', (list.d?.items || []).some((c) => c.billNo === made.d.item.billNo));
  const one = await call('GET', `/conversions/${encodeURIComponent(made.d.item.billNo)}`);
  t('it can be read back by bill number', one.s === 200 && one.d?.item?.weight === 100, `${one.s} ${JSON.stringify(one.d)}`);
  const bale = await call('GET', '/stock/bales');
  t('the bales it made are in the bale stock', (bale.d?.items || []).some((b) => String(b.materialName || b.material || '').includes(opt.d.toMaterials[0].split('-')[0])), JSON.stringify(bale.d?.items)?.slice(0, 150));

  // ---- more than there is ---------------------------------------------------------
  // over the floor but under the 1,000,000 kg a single row may carry, so this is the stock
  // guard answering and not the field check
  const tooMuch = Math.min(900_000, Math.max(from.available + 1000, from.available * 2));
  const short = await call('POST', '/conversions', body(tooMuch), { extra: { 'Idempotency-Key': idem() } });
  t('more than the floor holds is refused, and says by how much', short.s === 409 && /Not enough stock/.test(short.m || ''), `asked for ${tooMuch} of ${from.available}: ${short.s} ${short.m}`);

  // ---- two applications, one floor -------------------------------------------------
  const left = (await call('GET', '/conversions/options')).d.fromMaterials.find((f) => f.materialName === from.materialName).available;
  const nearly = Math.floor(left * 0.8);
  const [a, b] = await Promise.all([
    call('POST', '/conversions', body(nearly), { extra: { 'Idempotency-Key': idem() } }),
    call('POST', '/conversions', body(nearly), { extra: { 'Idempotency-Key': idem() } }),
  ]);
  t('two at once cannot both take the same stock', [a, b].filter((r) => r.s === 201).length === 1, `${a.s},${b.s}`);
  for (const r of [a, b]) if (r.s === 201) await call('DELETE', `/conversions/${r.d.item.id}`);

  // ---- undoing --------------------------------------------------------------------
  t('an undo without the scope is refused', (await call('DELETE', `/conversions/${made.d.item.id}`, undefined, { k: readOnly })).s === 403);
  t('another godown\'s key cannot undo it', (await call('DELETE', `/conversions/${made.d.item.id}`, undefined, { k: otherGodown })).s === 404);
  t('its own key can undo it', (await call('DELETE', `/conversions/${made.d.item.id}`)).s === 200);
  t('undoing it twice is a 404', (await call('DELETE', `/conversions/${made.d.item.id}`)).s === 404);
  const back = (await call('GET', '/conversions/options')).d.fromMaterials.find((f) => f.materialName === from.materialName)?.available;
  t('the undo puts the stock back', back === from.available, `${back} vs ${from.available}`);

  // ---- pinned to its own godown ----------------------------------------------------
  const cross = await call('POST', '/conversions', { ...body(10), locationId: 2 }, { extra: { 'Idempotency-Key': idem() } });
  t('a key cannot reach another godown by asking', String(cross.d?.item?.billNo || '').startsWith('BH/'), JSON.stringify(cross.d?.item) || cross.m);
  if (cross.d?.item?.id) await call('DELETE', `/conversions/${cross.d.item.id}`);
  t('another godown\'s key sees none of this godown\'s conversions',
    !((await call('GET', '/conversions', undefined, { k: otherGodown })).d?.items || []).some((c) => String(c.billNo).startsWith('BH/')));

  // ---- bale stickers ----------------------------------------------------------------
  const mk = (no, mat, wt, mc, d, tm) => String(no).padStart(5, '0') + mat.padEnd(5) + String(wt).padStart(8, '0') + mc.padEnd(7) + d + tm;
  const [[anItem]] = await pool.query("SELECT name FROM wms_items WHERE name LIKE '%-%' ORDER BY id LIMIT 1");
  const matCode = String(anItem.name).split('-')[0];
  t('scanning without the scope is refused', (await call('POST', '/bales', { code: mk(1, matCode, '452.50', 'V1TEST1', '30-12-2026', '10:15') }, { k: readOnly, extra: { 'Idempotency-Key': idem() } })).s === 403);
  t('an unregistered machine is refused', (await call('POST', '/bales', { code: mk(1, matCode, '452.50', 'NOSUCH9', '30-12-2026', '10:15') }, { extra: { 'Idempotency-Key': idem() } })).s === 400);
  await pool.query("INSERT INTO wms_bale_machines (machine_code, location_id) VALUES ('V1TEST1', 10) ON DUPLICATE KEY UPDATE location_id = 10");
  const scan = await call('POST', '/bales', { code: mk(1, matCode, '452.50', 'V1TEST1', '30-12-2026', '10:15') }, { extra: { 'Idempotency-Key': idem() } });
  t('a sticker is scanned from the phone', scan.s === 201, `${scan.s} ${scan.m}`);
  t('the same sticker again is refused', (await call('POST', '/bales', { code: mk(1, matCode, '452.50', 'V1TEST1', '30-12-2026', '10:15') }, { extra: { 'Idempotency-Key': idem() } })).s === 409);
  t('an impossible date is refused', (await call('POST', '/bales', { code: mk(2, matCode, '452.50', 'V1TEST1', '31-02-2026', '10:15') }, { extra: { 'Idempotency-Key': idem() } })).s === 400);
  t('the scan is in this godown\'s list', ((await call('GET', '/bales')).d?.items || []).some((r) => r.machineCode === 'V1TEST1'));
  t('another godown\'s key does not see it', !(((await call('GET', '/bales', undefined, { k: otherGodown })).d?.items) || []).some((r) => r.machineCode === 'V1TEST1'));
  t('only this godown\'s machines are listed', ((await call('GET', '/bales/machines')).d?.items || []).every((m) => m.locationId === 10));
  const mine = ((await call('GET', '/bales')).d?.items || []).find((r) => r.machineCode === 'V1TEST1');
  t('a mis-scan can be undone', (await call('DELETE', `/bales/${mine?.id}`)).s === 200);
  t('and then scanned again', (await call('POST', '/bales', { code: mk(1, matCode, '452.50', 'V1TEST1', '30-12-2026', '10:15') }, { extra: { 'Idempotency-Key': idem() } })).s === 201);

  // ---- the published description matches what is served ------------------------------
  const spec = await (await fetch(`${base}/v1/openapi.json`)).json();
  const paths = Object.keys(spec.paths || {});
  for (const p of ['/conversions', '/conversions/options', '/conversions/{id}', '/bales', '/stock/loose', '/whoami']) {
    t(`openapi.json describes ${p}`, paths.includes(p), paths.join(' '));
  }
} catch (e) {
  t('the run finished', false, e.stack || e.message);
} finally {
  await pool.query("DELETE FROM wms_bale_scans WHERE machine_code = 'V1TEST1'").catch(() => {});
  await pool.query("DELETE FROM wms_bale_machines WHERE machine_code = 'V1TEST1'").catch(() => {});
  await pool.query("DELETE FROM wms_api_clients WHERE name LIKE 'v1 test - %'").catch(() => {});
  await pool.end().catch(() => {});
  api.kill();
  console.log(`\n==== ${pass}/${pass + fail} passed, ${fail} failed ====`);
  process.exit(fail ? 1 : 0);
}
