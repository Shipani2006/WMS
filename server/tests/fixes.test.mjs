import 'dotenv/config'; // run from the server folder with the API on 5100: npm run test:fixes
// Regression checks for the bugs found in the senior-tester pass (docs/QA_BUG_REPORT.md).
import bcrypt from 'bcryptjs';
import { pool } from '../src/config/db.js';

const base = 'http://localhost:5100/api';
let failed = 0; let total = 0;
const t = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); };
const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  const j = ct.includes('json') ? await r.json().catch(() => ({})) : {};
  return { s: r.status, j, d: j.data, m: j.message };
};
const login = async (u, p) => (await call('POST', '/auth/login', { username: u, password: p })).d?.token;

const PW = 'FixCheck#2026';
const made = { users: [], wmsUsers: [], weighments: [], partners: [], sheets: [] };
try {
  const admin = await login('admin', process.env.SEED_ADMIN_PASSWORD);
  t('admin signs in', !!admin);

  // a godown + supervisor account, removed at the end
  const [[role]] = await pool.query("SELECT id FROM roles WHERE code = 'godown'");
  const [[sroleRow]] = await pool.query("SELECT id FROM roles WHERE code = 'supervisor'");
  const hash = await bcrypt.hash(PW, 10);
  for (const [name, rid] of [['fix_godown', role.id], ['fix_super', sroleRow.id]]) {
    const [r] = await pool.query('INSERT INTO users (name, username, email, password_hash, role_id, is_active) VALUES (?,?,?,?,?,1)', [name, name, `${name}@example.test`, hash, rid]);
    made.users.push(r.insertId);
  }
  const godown = await login('fix_godown', PW); const sup = await login('fix_super', PW);

  // 1-3 access control
  t('#1 godown dashboard has no van profit', (await call('GET', '/wms-trans/dashboard', null, godown)).d?.van?.profit === null);
  t('#1 admin dashboard still has van profit', typeof (await call('GET', '/wms-trans/dashboard', null, admin)).d?.van?.profit === 'number');
  t('#2 godown cannot read van P&L', (await call('GET', '/wms/van/reports/detail?from=2026-01-01&to=2026-12-31', null, godown)).s === 403);
  t('#2 godown cannot read van monthly', (await call('GET', '/wms/van/reports/monthly', null, godown)).s === 403);
  t('#2 supervisor can read van P&L', (await call('GET', '/wms/van/reports/detail?from=2026-01-01&to=2026-12-31', null, sup)).s === 200);
  t('#3 godown cannot read partywise', (await call('GET', '/wms-trans/reports/partywise?from=2026-01-01&to=2026-12-31', null, godown)).s === 403);
  t('#3 godown cannot download partywise', (await call('GET', '/wms-trans/reports/partywise/download?from=2026-01-01&to=2026-12-31', null, godown)).s === 403);

  // 4-5 user master passwords
  const um = await call('GET', '/wms-trans/user-master', null, admin);
  t('#4 user master never returns passwords', um.s === 200 && um.d.items.every((u) => !u.password));
  const [[loc]] = await pool.query('SELECT id FROM wms_locations ORDER BY id LIMIT 1');
  const weak = await call('POST', '/wms-trans/user-master', { userName: 'fixweak', password: 'abc123', locationId: loc.id, status: 'Active' }, admin);
  t('#5 weak password refused', weak.s === 400, weak.s);
  const html = await call('POST', '/wms-trans/user-master', { userName: '<b>x</b>', password: PW, locationId: loc.id, status: 'Active' }, admin);
  t('#11 HTML in user name refused', html.s === 400, html.s);
  const mk = await call('POST', '/wms-trans/user-master', { userName: 'fixwms', password: PW, locationId: loc.id, status: 'Active' }, admin);
  t('user master user created', mk.s === 201, mk.s + ' ' + mk.m);
  if (mk.d?.item?.id) made.wmsUsers.push(mk.d.item.id);
  // 41 they can sign in
  const wtok = await login('fixwms', PW);
  t('#41 user-master user can sign in', !!wtok);
  const me = await call('GET', '/auth/me', null, wtok);
  t('#41 their role is godown', me.d?.user?.role === 'godown', JSON.stringify(me.d));

  // 6-7 logout + change password revoke tokens
  const tmp = await login('fix_godown', PW);
  t('token works before sign out', (await call('GET', '/auth/me', null, tmp)).s === 200);
  await call('POST', '/auth/logout', null, tmp);
  t('#7 token stops working after sign out', (await call('GET', '/auth/me', null, tmp)).s === 401);
  const t2 = await login('fix_godown', PW);
  t('#7 wrong current password refused', (await call('POST', '/auth/change-password', { currentPassword: 'nope', newPassword: 'NewPass#2026x' }, t2)).s === 400);
  t('#7 weak new password refused', (await call('POST', '/auth/change-password', { currentPassword: PW, newPassword: 'short' }, t2)).s === 400);
  const ch = await call('POST', '/auth/change-password', { currentPassword: PW, newPassword: 'NewPass#2026x' }, t2);
  t('#7 password changed', ch.s === 200, ch.s + ' ' + ch.m);
  t('#7 old token dead after password change', (await call('GET', '/auth/me', null, t2)).s === 401);
  t('#7 new password works', !!(await login('fix_godown', 'NewPass#2026x')));

  // weighment
  const wo = (await call('GET', '/wms/options', null, admin)).d;
  const vendor = wo.parties.find((p) => /vendor/i.test(p.kind || '')) || wo.parties[0];
  const customer = wo.parties.find((p) => /customer/i.test(p.kind || ''));
  const mat = wo.materials[0]; const sname = wo.supervisors[0]?.name;
  const W = { vehicleNumber: 'FIX 01 AA 0001', transactionType: 'Purchase', locationType: 'Godown', partyId: vendor.id, weighbridge: 'Weighment One', grossWeight: 30000, tareWeight: 10000, supervisorName: sname, items: [{ materialId: mat.id, materialName: mat.name, rate: 10, materialWeight: 20000 }] };
  const post = (over) => call('POST', '/wms/weighments', { ...W, ...over }, admin);
  const ok = await post({});
  t('weighment saved', ok.s === 201, ok.s + ' ' + ok.m);
  if ((ok.d?.id)) made.weighments.push(ok.d.id);
  const okNo = ok.d?.billNo || '';
  t('#24 bill number starts BH/GP for a purchase', /^BH\/GP\/\d{4}\/\d+$/.test(okNo), okNo);
  if (customer) {
    const s = await post({ transactionType: 'Sales', locationType: 'Outside', partyId: customer.id });
    if (s.d?.id) made.weighments.push(s.d.id);
    t('#25 sales bill uses DC series', /^BH\/DC\//.test(s.d?.billNo || ''), s.d?.billNo + ' ' + s.m);
    const nc = await post({ transactionType: 'Sales', locationType: 'Outside', partyId: undefined });
    t('#21 sales without customer refused', nc.s === 400, nc.s);
  }
  const refused = async (label, over, code = 400) => { const r = await post(over); if (r.d?.id) made.weighments.push(r.d.item.id); t(label, r.s === code, r.s + ' ' + r.m); };
  await refused('#8 HTML in vehicle number refused', { vehicleNumber: '<script>x</script>' });
  await refused('#12 200-char vehicle number refused (not 500)', { vehicleNumber: 'A'.repeat(200) });
  await refused('#13 gross 1e15 refused (not 500)', { grossWeight: 1e15 });
  await refused('#18 negative item weight refused', { items: [{ ...W.items[0], materialWeight: -5 }] });
  await refused('#19 item weight above gross-tare refused', { items: [{ ...W.items[0], materialWeight: 999999 }] });
  await refused('#20 unknown material refused', { items: [{ ...W.items[0], materialName: 'NOT A MATERIAL 123' }] });
  await refused('#22 remarks over 500 refused (not cut)', { remarks: 'x'.repeat(600) });
  await refused('#23 e-way over 30 refused (not cut)', { ewayBillNo: '1'.repeat(40) });
  await refused('#9 unknown supervisor refused', { supervisorName: '<img src=x>' });

  // 43 stock follows the bill
  {
    const stockOf = async () => {
      const r = await call('GET', '/wms-trans/reports/stock', null, admin);
      return Number((r.d?.items || []).filter((x) => x.materialName === mat.name && /bhosari/i.test(x.location)).reduce((a, x) => a + x.quantity, 0));
    };
    const before = await stockOf();
    const pur = await post({ vehicleNumber: 'FIX 01 ST 0001' });
    if (pur.d?.id) made.weighments.push(pur.d.id);
    t('#43 purchase adds to stock', Math.abs((await stockOf()) - (before + 20000)) < 0.01, `${before} -> ${await stockOf()}`);
    if (customer) {
      const sl = await post({ vehicleNumber: 'FIX 01 ST 0002', transactionType: 'Sales', locationType: 'Outside', partyId: customer.id });
      if (sl.d?.id) made.weighments.push(sl.d.id);
      t('#43 sale takes from stock', Math.abs((await stockOf()) - before) < 0.01, `${before} -> ${await stockOf()}`);
      await call('DELETE', `/wms/weighments/${sl.d?.id}`, null, admin);
      t('#43 deleting the sale puts stock back', Math.abs((await stockOf()) - (before + 20000)) < 0.01);
    }
    await call('DELETE', `/wms/weighments/${pur.d?.id}`, null, admin);
    t('#43 deleting the purchase removes it', Math.abs((await stockOf()) - before) < 0.01);
  }

  // partner
  const P = { partyName: 'FIX Partner One', partyType: 'Vendor', status: 'Active' };
  const pp = async (label, over, code = 400) => { const r = await call('POST', '/wms-trans/business-partners', { ...P, ...over }, admin); if (r.d?.item?.id || r.d?.id) made.partners.push(r.d?.item?.id || r.d?.id); t(label, r.s === code, r.s + ' ' + r.m); return r; };
  await pp('#10 HTML in partner name refused', { partyName: '<b>x</b>' });
  await pp('#32 400-char partner name refused (not cut)', { partyName: 'N'.repeat(400) });
  await pp('#33 GSTIN/PAN mismatch refused', { gstin: '27ABCDE1234F1Z5', panNo: 'ZZZZZ9999Z' });
  await pp('#34 letters in bank account refused', { accountNo: 'ABC123XYZ' });
  const gp = await pp('partner created', {}, 201);
  const pid = gp.d?.item?.id || gp.d?.id;
  t('#17 PUT partner abc is 404 not 500', (await call('PUT', '/wms-trans/business-partners/abc', P, admin)).s === 404);
  t('#16 non-numeric id on WMS Trans route is 404', (await call('DELETE', '/wms-trans/user-master/abc', null, admin)).s === 404);
  if (pid) {
    const used = await call('POST', '/wms/weighments', { ...W, partyId: undefined, partnerId: pid }, admin);
    if (used.d?.id) made.weighments.push(used.d.id);
    t('weighment on the new partner saved', used.s === 201, used.s + ' ' + used.m);
    t('#35 partner on a bill cannot be deleted', (await call('DELETE', `/wms-trans/business-partners/${pid}`, null, admin)).s === 409);
  }

  // load sheet
  const L = { invNo: 'FIX/LS/1', loadDate: '2026-12-10', lorryNo: 'MH12AB1234', transportName: 'FIX Transport', materialName: 'WASTE PAPER', totalTonage: 10, deduction: 0, perTon: 1000, loadCharge: 0, secondWeighment: 0, lorryBal: 0 };
  const ls = (over) => call('POST', '/wms/load-sheets', { ...L, ...over }, admin);
  const first = await ls({}); if (first.d?.item?.id || first.d?.id) made.sheets.push(first.d?.item?.id || first.d?.id);
  t('load sheet saved', first.s === 201, first.s + ' ' + first.m);
  const ref = async (label, over) => { const r = await ls(over); if (r.d?.item?.id) made.sheets.push(r.d.item.id); t(label, r.s === 400, r.s + ' ' + r.m); };
  const dupe = await ls({}); t('#31 duplicate invoice number refused (409)', dupe.s === 409, dupe.s);
  await ref('#14 impossible date 2026-02-31 refused (not 500)', { invNo: 'FIX/LS/2', loadDate: '2026-02-31' });
  await ref('#27 date in 1900 refused', { invNo: 'FIX/LS/3', loadDate: '1900-01-01' });
  await ref('#27 date in 2031 refused', { invNo: 'FIX/LS/4', loadDate: '2031-01-01' });
  await ref('#28 31+ character lorry no refused', { invNo: 'FIX/LS/5', lorryNo: 'L'.repeat(40) });
  await ref('#29 letters in account no refused', { invNo: 'FIX/LS/6', accountNumber: 'ABCDEF1234' });
  await ref('#30 bad IFSC refused', { invNo: 'FIX/LS/7', ifscCode: 'BADCODE' });

  // reports / filters
  t('#38 impossible report date refused', (await call('GET', '/wms-trans/reports/bills?from=2026-13-45&to=2026-12-31', null, admin)).s === 400);
  t('#39 stock asOf junk refused', (await call('GET', '/wms/stock/loose?asOf=junk', null, admin)).s === 400);
  t('#40 van monthly bad date refused', (await call('GET', '/wms/van/reports/monthly?from=2026-13-01', null, admin)).s === 400);
  t('#15 conversion 1e15 refused (not 500)', [400, 409].includes((await call('POST', '/wms/conversions', { toMaterial: 'x', items: [{ materialName: 'x', weight: 1e15 }] }, admin)).s));

  // bill numbers
  if (made.weighments[0]) {
    const id = made.weighments[0];
    t('#36 bill no of 200 chars refused', (await call('PUT', `/wms-trans/bills/${id}/bill-no`, { billNo: 'A/'.repeat(100) }, admin)).s === 400);
    t('#37 bill no free text refused', (await call('PUT', `/wms-trans/bills/${id}/bill-no`, { billNo: 'hello world' }, admin)).s === 400);
  }
  // 42 imported bills searchable
  const imp = await call('GET', '/wms-trans/bills?from=2026-01-01&to=2026-11-30', null, admin);
  t('#42 imported bills show in Update Bill pages', imp.s === 200 && imp.d?.items?.some((b) => b.id >= 2_000_000_000), imp.s + ' ' + (imp.d?.items?.length ?? ''));
  // 26 IST date
  const hr = new Date().toISOString().slice(11, 13);
  t('#26 bill date is the IST date', ok.d && (await call('GET', `/wms-trans/bills?billNo=${encodeURIComponent(okNo)}`, null, admin)).d?.items?.[0]?.billDate === new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10));
} finally {
  for (const id of made.weighments) { await pool.query("DELETE FROM wms_stock_entries WHERE source = 'weighment' AND note = ?", [`w:${id}`]).catch(() => {}); await pool.query('DELETE FROM wms_weighment_items WHERE weighment_id = ?', [id]).catch(() => {}); await pool.query('DELETE FROM wms_weighments WHERE id = ?', [id]).catch(() => {}); }
  for (const id of made.partners) await pool.query('DELETE FROM wms_business_partners WHERE id = ?', [id]).catch(() => {});
  await pool.query("DELETE FROM wms_business_partners WHERE party_name LIKE 'FIX Partner%'").catch(() => {});
  for (const id of made.sheets) await pool.query('DELETE FROM wms_load_sheets WHERE id = ?', [id]).catch(() => {});
  await pool.query("DELETE FROM wms_load_sheets WHERE inv_no LIKE 'FIX/LS/%'").catch(() => {});
  await pool.query("DELETE FROM wms_stock_entries WHERE source = 'weighment' AND note IN (SELECT CONCAT('w:', id) FROM wms_weighments WHERE vehicle_number LIKE 'FIX 01%')").catch(() => {});
  await pool.query("DELETE FROM wms_weighments WHERE vehicle_number LIKE 'FIX 01%'").catch(() => {});
  for (const id of made.wmsUsers) await pool.query('DELETE FROM wms_users WHERE id = ?', [id]).catch(() => {});
  await pool.query("DELETE FROM wms_users WHERE user_name LIKE 'fix%'").catch(() => {});
  for (const id of made.users) await pool.query('DELETE FROM users WHERE id = ?', [id]).catch(() => {});
  await pool.query("DELETE FROM users WHERE username LIKE 'fix\\_%'").catch(() => {});
  console.log(`\n==== ${total - failed}/${total} passed ====`);
  await pool.end();
  if (failed) process.exitCode = 1;
}
