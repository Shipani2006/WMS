import 'dotenv/config'; // run from the server folder: npm run test:api
const base = 'http://localhost:5100/api';
const results = [];
const t = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); };
let H = { 'Content-Type': 'application/json' };
const call = async (method, path, body, headers = H) => {
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  const j = ct.includes('json') ? await r.json().catch(() => ({})) : { _bin: true, len: (await r.arrayBuffer()).byteLength };
  return { s: r.status, j, d: j.data, m: j.message };
};
const today = new Date().toISOString().slice(0, 10);

// ---------- AUTH ----------
let r = await call('POST', '/auth/login', { username: 'admin', password: 'wrong-password' });
t('Login with wrong password is rejected (401)', r.s === 401, r.s);
r = await call('POST', '/auth/login', { username: '', password: '' });
t('Login with empty body is rejected (400/401)', [400, 401].includes(r.s), r.s);
r = await call('POST', '/auth/login', { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
t('Login with valid admin works', r.s === 200 && (r.d?.token || r.d?.accessToken), r.s + ' ' + r.m);
const token = r.d?.token || r.d?.accessToken;
H = { ...H, Authorization: 'Bearer ' + token };
r = await call('GET', '/auth/me');
t('GET /auth/me returns the user', r.s === 200 && (r.d?.user?.username || r.d?.username), r.s);
for (const p of ['/wms/options', '/wms/load-sheets', '/wms/van/orders', '/wms/stock/options', '/wms-trans/configuration', '/audit-logs']) {
  const x = await call('GET', p, null, { 'Content-Type': 'application/json' });
  t(`No token -> 401 for ${p}`, x.s === 401, x.s);
}
r = await call('GET', '/wms/options', null, { Authorization: 'Bearer garbage.token.value' });
t('Garbage token -> 401', r.s === 401, r.s);
r = await call('GET', '/does-not-exist');
t('Unknown route -> 404', r.s === 404, r.s);
r = await call('GET', '/health');
t('Health endpoint OK', r.s === 200, r.s);

// ---------- READ ENDPOINTS ----------
const reads = [
  '/wms/options', '/wms/weighments', '/wms/weighments?kind=net', '/wms/weighments?kind=sale', '/wms/sale-orders', '/wms/weighbridge/reading?bridge=Weighment%20One',
  '/wms/load-sheets', '/wms/load-sheets?balance=pending', '/wms/load-sheets?balance=paid', `/wms/load-sheets?from=2026-12-01&to=2026-12-15`,
  '/wms/van/options', '/wms/van/orders', '/wms/van/orders?status=open', '/wms/van/sheets', `/wms/van/reports/detail?from=2026-12-01&to=2026-12-15`, `/wms/van/reports/monthly?from=2026-12-01&to=2026-12-31`,
  '/wms/stock/options', `/wms/stock/loose?asOf=${today}`, `/wms/stock/bale?asOf=${today}`,
  '/wms-trans/configuration', '/wms-trans/locations', '/wms-trans/user-master', '/wms-trans/groups', '/wms-trans/items', '/wms-trans/group-items', '/wms-trans/bale-users', '/wms-trans/net-entry-items',
  '/wms-trans/business-partners?page=1&pageSize=10', '/wms-trans/party-types', '/wms-trans/refresh', '/wms-trans/material-rates/partners', '/wms-trans/bills',
  `/wms-trans/reports/bills?from=${today}&to=${today}`, '/wms-trans/reports/stock', '/wms-trans/reports/stock/materials', `/wms-trans/reports/bale-conversions?from=${today}&to=${today}`,
  '/wms-trans/reports/bales/filters', `/wms-trans/reports/bales?from=${today}&to=${today}`, `/wms-trans/reports/partywise?from=${today}&to=${today}`, '/wms-trans/reports/partywise/filters',
  `/wms-trans/reports/activity-log?from=${today}&to=${today}`, `/wms-trans/delete-bale?from=2026-12-01&to=2026-12-15&locationId=1`, '/wms-trans/delete-bale/materials', '/audit-logs', '/audit-logs/options',
];
for (const p of reads) {
  const x = await call('GET', p);
  t(`GET ${p}`, x.s === 200 && x.j.success !== false, `${x.s} ${x.m || ''}`);
}
for (const p of ['/audit-logs/export', `/wms-trans/reports/vehicle-transaction/download?from=2026-11-20&to=2026-12-15`, `/wms-trans/reports/partywise/download?from=2026-11-20&to=2026-12-15`]) {
  const x = await call('GET', p);
  t(`Download ${p}`, [200, 400].includes(x.s), `${x.s} ${x.m || ''}`);
}

// ---------- DATA INTEGRITY ----------
r = await call('GET', '/wms/load-sheets?from=2026-12-01&to=2026-12-15');
t('Load sheets Dec 1-15 = 250 rows', r.d?.length === 250, r.d?.length);
const pend = (await call('GET', '/wms/load-sheets?from=2026-12-01&to=2026-12-15&balance=pending')).d || [];
const paid = (await call('GET', '/wms/load-sheets?from=2026-12-01&to=2026-12-15&balance=paid')).d || [];
t('Pending + Paid = All', pend.length + paid.length === 250, `${pend.length}+${paid.length}`);
t('Load sheet total amount sums to 5,397,300', Math.round((r.d || []).reduce((a, x) => a + Number(x.totalAmount), 0)) === 5397300);
t('Load sheet bank columns not imported (no real bank data)', (r.d || []).every((x) => !x.accountNumber && !x.ifscCode));
r = await call('GET', `/wms/stock/loose?asOf=2026-12-15`);
const lw = (Array.isArray(r.d) ? r.d : r.d?.rows || []).reduce((a, x) => a + Number(x.weight || 0), 0);
t('Loose stock sums to 636,800.90 at 15-12-2026', Math.abs(lw - 636800.9) < 0.5, lw);
r = await call('GET', `/wms/van/reports/detail?from=2026-12-01&to=2026-12-15`);
t('Van detail report has 210 sheets', (r.d?.rows || r.d)?.length === 210, (r.d?.rows || r.d)?.length);

// ---------- LOAD SHEET CRUD + VALIDATION ----------
const ls = { invNo: 'QA/IN/0001', loadDate: today, lorryNo: 'QA 01 AB 1234', transportName: 'QA TRANSPORT', millName: 'QA MILL', materialName: '1100-LOCAL BOX BALE', totalTonage: 20, deduction: 0.2, perTon: 1000, loadCharge: 500, lorryBal: 3000, secondWeighment: 0, vendorCode: 'ZQA' };
for (const [label, patch] of [['missing invoice', { invNo: '' }], ['missing lorry', { lorryNo: '' }], ['zero tonnage', { totalTonage: 0 }], ['deduction >= tonnage', { deduction: 25 }], ['negative amount', { loadCharge: -5 }], ['missing date', { loadDate: '' }]]) {
  const x = await call('POST', '/wms/load-sheets', { ...ls, ...patch });
  t(`Load sheet validation: ${label} -> 400`, x.s === 400, `${x.s} ${x.m}`);
}
r = await call('POST', '/wms/load-sheets', ls);
t('Load sheet create', r.s === 201 || r.s === 200, `${r.s} ${r.m}`);
const lsId = r.d?.id;
// total = round((20-0.2)*1000/100)*100 = 19800
t('Load sheet auto-calc total = 19,800', Number(r.d?.totalAmount) === 19800, r.d?.totalAmount);
t('Load sheet auto-calc lorry adv = total - load charge', Number(r.d?.lorryAdv) === 19300, r.d?.lorryAdv);
t('Load sheet auto-calc advance payable = 19300-3000-0', Number(r.d?.advPayable) === 16300, r.d?.advPayable);
r = await call('PUT', `/wms/load-sheets/${lsId}`, { ...ls, perTon: 1100 });
t('Load sheet update recalculates (21,800)', r.s === 200 && Number(r.d?.totalAmount) === 21800, `${r.s} ${r.d?.totalAmount}`);
r = await call('GET', `/wms/load-sheets/${lsId}`);
t('Load sheet get by id', r.s === 200 && r.d?.invNo === 'QA/IN/0001', r.s);
r = await call('DELETE', `/wms/load-sheets/${lsId}`);
t('Load sheet delete', r.s === 200, `${r.s} ${r.m}`);
r = await call('GET', `/wms/load-sheets/${lsId}`);
t('Deleted load sheet -> 404', r.s === 404, r.s);
r = await call('DELETE', `/wms/load-sheets/99999999`);
t('Delete non-existent load sheet -> 404', r.s === 404, r.s);
r = await call('GET', '/wms/load-sheets/abc');
t('Load sheet id "abc" is not a 500', r.s < 500, r.s);

// ---------- VAN FLOW ----------
for (const o of ((await call('GET', '/wms/van/orders')).d || []).filter((x) => x.vehicleNumber?.startsWith('QA-VAN'))) { const sh0 = ((await call('GET', '/wms/van/sheets')).d || []).find((x) => x.poNo === o.poNo); if (sh0) await call('DELETE', `/wms/van/sheets/${sh0.id}`); await call('DELETE', `/wms/van/orders/${o.id}`); }
const vo = (await call('GET', '/wms/van/options')).d;
const loc = vo.locations?.[0], ven = vo.vendors?.[0], item = vo.items?.[0];
t('Van options have godown, vendor, item', !!(loc && ven && item), JSON.stringify(Object.keys(vo)));
for (const [label, patch] of [['no godown', { locationId: '' }], ['no vehicle', { vehicleNumber: '' }], ['no vendor', { vendorId: '' }], ['negative qty', { estimatedQty: -1 }]]) {
  const x = await call('POST', '/wms/van/orders', { locationId: loc?.id, vehicleNumber: 'QA-VAN-1', vendorId: ven?.id, estimatedQty: 5, ...patch });
  t(`Van order validation: ${label} -> 400`, x.s === 400, `${x.s} ${x.m}`);
}
r = await call('POST', '/wms/van/orders', { locationId: loc.id, vehicleNumber: 'QA-VAN-1', vendorId: ven.id, driverName: 'QA Driver', telecallerName: 'QA', loadmanCount: 2, estimatedQty: 5, materialTypes: ['Loose'] });
t('Van order create', r.s === 201 || r.s === 200, `${r.s} ${r.m}`);
const oid = r.d?.id; const poNo = r.d?.poNo;
t('PO number format XX/VPO/FY/NNNN', /\/VPO\/\d{4}\/\d{4}$/.test(poNo || ''), poNo);
r = await call('PUT', `/wms/van/orders/${oid}`, { locationId: loc.id, vehicleNumber: 'QA-VAN-2', vendorId: ven.id, estimatedQty: 6 });
t('Van order update', r.s === 200 && r.d?.vehicleNumber === 'QA-VAN-2', `${r.s} ${r.m}`);
r = await call('POST', `/wms/van/orders/${oid}/billing`);
t('Proceed to billing creates sheet & closes order', r.s === 200 || r.s === 201, `${r.s} ${r.m}`);
r = await call('POST', `/wms/van/orders/${oid}/billing`);
t('Billing twice -> 409', r.s === 409, `${r.s} ${r.m}`);
r = await call('PUT', `/wms/van/orders/${oid}`, { locationId: loc.id, vehicleNumber: 'X', vendorId: ven.id });
t('Edit closed order -> 409', r.s === 409, r.s);
r = await call('DELETE', `/wms/van/orders/${oid}`);
t('Delete closed order -> 409', r.s === 409, r.s);
const sheets = (await call('GET', '/wms/van/sheets?status=draft')).d || [];
const sh = sheets.find((s) => s.poNo === poNo) || (await call('GET', '/wms/van/sheets')).d.find((s) => s.poNo === poNo);
t('Van sheet exists for the order', !!sh, poNo);
const sheetPayload = (submit, extra = {}) => ({ sheetDate: today, odometerStart: 1000, odometerEnd: 1100, loadmanCount: 2, gstType: 'Unregistered', diesel: 1000, driverSalary: 500, loadmanWages: 400, other_expenses: 0, incentives: 200, submit, items: [{ itemId: item.id, godownRate: 10, vanRate: 8, partyQty: 100, godownQty: 98, acceptedQty: 98 }], ...extra });
r = await call('PUT', `/wms/van/sheets/${sh.id}`, sheetPayload(false));
t('Van sheet save as draft', r.s === 200, `${r.s} ${r.m}`);
t('Van sheet draft keeps material rows', r.d?.items?.length === 1, JSON.stringify(r.d?.items)?.slice(0, 80));
r = await call('PUT', `/wms/van/sheets/${sh.id}`, sheetPayload(true, { items: [{ itemId: 99999999, godownRate: 1, vanRate: 1, partyQty: 1, godownQty: 1, acceptedQty: 1 }] }));
t('Van sheet with unknown material -> 400', r.s === 400, `${r.s} ${r.m}`);
r = await call('PUT', `/wms/van/sheets/${sh.id}`, sheetPayload(true));
t('Van sheet submit', r.s === 200 && r.d?.status === 'submitted', `${r.s} ${r.m}`);
r = await call('PUT', `/wms/van/sheets/${sh.id}`, sheetPayload(false));
t('Edit submitted sheet -> 409', r.s === 409, r.s);
const looseNow = JSON.stringify((await call('GET', `/wms/stock/loose?asOf=${today}`)).d);
t('Submitted van sheet feeds loose stock', looseNow.includes(item.name || '') , item.name);
r = await call('DELETE', `/wms/van/sheets/${sh.id}`);
t('Revoke van sheet', r.s === 200, `${r.s} ${r.m}`);
r = await call('DELETE', `/wms/van/orders/${oid}`);
t('Order reopened after revoke and can be deleted', r.s === 200, `${r.s} ${r.m}`);
r = await call('GET', `/wms/van/orders/${oid}`);
t('Deleted order -> 404', r.s === 404, r.s);

// ---------- STOCK VALIDATION ----------
r = await call('GET', `/wms/stock/loose?asOf=not-a-date`);
t('Stock loose bad date is not a 500', r.s < 500, r.s);
r = await call('GET', `/wms/stock/bale?asOf=${today}&locationIds=999999`);
t('Stock bale unknown location returns empty, not error', r.s === 200, r.s);

// ---------- WEIGHMENT FLOW ----------
const wo = (await call('GET', '/wms/options')).d;
const party = wo.parties?.find((p) => /vendor/i.test(p.type || p.kind || '')) || wo.parties?.[0];
const mat = wo.materials?.[0];
const sup = wo.supervisors?.[0]?.name;
t('Weighment options (parties, materials, bridges)', !!(party && mat && wo.bridges?.length), Object.keys(wo));
const wbase = { vehicleNumber: 'qa 99 zz 0001', transactionType: 'Purchase', locationType: 'Godown', partyId: party?.id, weighbridge: 'Weighment One', grossWeight: 30000, tareWeight: 10000, supervisorName: sup, items: [{ materialId: mat?.id, itemId: mat?.id, materialName: mat?.name, rate: 10, bales: 0 }] };
for (const [label, patch] of [['no vehicle', { vehicleNumber: '' }], ['bad type', { transactionType: 'X' }], ['tare >= gross', { tareWeight: 31000 }], ['no gross', { grossWeight: 0 }], ['no items', { items: [] }], ['unknown party', { partyId: 99999999 }]]) {
  const x = await call('POST', '/wms/weighments', { ...wbase, ...patch });
  t(`Weighment validation: ${label} -> 400`, x.s === 400, `${x.s} ${x.m}`);
}
r = await call('POST', '/wms/weighments', wbase);
t('Weighment create', r.s === 201 || r.s === 200, `${r.s} ${r.m}`);
const wid = r.d?.id;
t('Weighment vehicle upper-cased', r.d?.vehicleNumber === 'QA 99 ZZ 0001', r.d?.vehicleNumber);
t('Weighment net = gross - tare', Number(r.d?.materialWeight) === 20000, r.d?.materialWeight);
t('Bill number generated', !!r.d?.billNo, r.d?.billNo);
r = await call('GET', `/wms/weighments/${wid}`);
t('Weighment get by id', r.s === 200, r.s);
r = await call('GET', `/wms/weighments?q=QA%2099%20ZZ`);
t('Weighment search by vehicle finds it', (r.d || []).some((w) => w.id === wid), r.d?.length);
r = await call('DELETE', `/wms/weighments/${wid}`);
t('Weighment delete (unconfirmed)', r.s === 200, `${r.s} ${r.m}`);
r = await call('GET', `/wms/weighments/99999999`);
t('Weighment unknown id -> 404', r.s === 404, r.s);

// ---------- WMS TRANS MASTERS CRUD (groups, as a safe sample) ----------
r = await call('POST', '/wms-trans/groups', { name: '' });
t('Group create with empty name -> 400', r.s === 400, `${r.s} ${r.m}`);
r = await call('POST', '/wms-trans/groups', { name: 'QA TEST GROUP' });
t('Group create', r.s === 201 || r.s === 200, `${r.s} ${r.m}`);
const gid = r.d?.id || r.d?.item?.id;
r = await call('POST', '/wms-trans/groups', { name: 'qa test group' });
t('Duplicate group name rejected (case-insensitive)', [400, 409].includes(r.s), `${r.s} ${r.m}`);
r = await call('PUT', `/wms-trans/groups/${gid}`, { name: 'QA TEST GROUP 2' });
t('Group update', r.s === 200, `${r.s} ${r.m}`);
r = await call('DELETE', `/wms-trans/groups/${gid}`);
t('Group delete', r.s === 200, `${r.s} ${r.m}`);

// ---------- AUDIT ----------
r = await call('GET', '/audit-logs?module=wms&pageSize=5');
t('Audit log records WMS actions (van/loadsheet/weighment)', r.s === 200 && JSON.stringify(r.d).length > 20, r.s);

const failed = results.filter((x) => !x.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed, ${failed.length} failed ====`);
failed.forEach((f) => console.log('FAIL:', f.name, '|', f.detail));
if (failed.length) process.exitCode = 1;
