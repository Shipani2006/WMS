// Full application test (500+ cases). Runs ONLY against the _test copy of the database, never the real one.
//   1. node tests/setup-test-db.mjs
//   2. DB_NAME=<db>_test PORT=5199 node src/server.js
//   3. node tests/full.test.mjs
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

dotenv.config();
if (!process.env.DB_NAME.endsWith('_test')) process.env.DB_NAME += '_test';
const { pool } = await import('../src/config/db.js');

const base = process.env.TEST_API || 'http://localhost:5199/api';
const results = new Map(); // category -> { pass, fail }
const failures = [];
let cat = '';
const t = (name, ok, detail = '') => {
  const r = results.get(cat) || { pass: 0, fail: 0 };
  if (ok) r.pass++; else { r.fail++; failures.push(`[${cat}] ${name}  -> ${String(detail).slice(0, 220)}`); }
  results.set(cat, r);
};
const call = async (method, path, body, token, raw) => {
  try {
    const r = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
    });
    const ct = r.headers.get('content-type') || '';
    const j = ct.includes('json') ? await r.json().catch(() => ({})) : {};
    if (!ct.includes('json')) await r.arrayBuffer();
    return { s: r.status, d: j.data, m: j.message, ct };
  } catch (e) { return { s: 0, m: e.message }; }
};
const refused = (r) => r.s >= 400 && r.s < 500;
const say = (r) => `${r.s} ${r.m || ''}`;
const expect = async (name, method, path, body, token, status) => {
  const r = await call(method, path, body, token);
  const ok = Array.isArray(status) ? status.includes(r.s) : status === 'refused' ? refused(r) : r.s === status;
  t(name, ok, say(r));
  return r;
};
const one = async (sql, args) => (await pool.query(sql, args))[0][0];
const day = (offset = 0) => new Date(Date.now() + 5.5 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
const today = day();

/* ------------------------------------------------------------ accounts */
const PW = 'FullTest#2026';
const hash = await bcrypt.hash(PW, 10);
const role = async (code) => (await one('SELECT id FROM roles WHERE code = ?', [code])).id;
for (const [name, code, active] of [['t_admin', 'admin', 1], ['t_head', 'head', 1], ['t_super', 'supervisor', 1], ['t_godown', 'godown', 1], ['t_off', 'supervisor', 0]]) {
  await pool.query('INSERT INTO users (name, username, email, password_hash, role_id, is_active) VALUES (?,?,?,?,?,?)', [name, name, `${name}@example.test`, hash, await role(code), active]);
}
const login = async (u) => (await call('POST', '/auth/login', { username: u, password: PW })).d?.token;
const admin = await login('t_admin');
const head = await login('t_head');
const sup = await login('t_super');
const god = await login('t_godown');
if (!admin || !head || !sup || !god) { console.log('Could not sign in on the test server. Is it running on the _test database?'); process.exit(1); }
const mk = await call('POST', '/wms-trans/user-master', { userName: 't_loc', password: PW, locationId: 2, status: 'Active' }, admin);
const loc = await login('t_loc'); // a godown person of location 2 (Madhavaram)

/* ------------------------------------------------------------ 1. every endpoint needs a sign-in */
const ENDPOINTS = [
  ['GET', '/auth/me'], ['POST', '/auth/logout'], ['POST', '/auth/change-password'],
  ['GET', '/audit-logs'], ['GET', '/audit-logs/options'], ['GET', '/audit-logs/export'],
  ...['partners', 'options', 'weighbridge/reading', 'weighments', 'weighments/1', 'sale-orders', 'load-sheets', 'load-sheets/1', 'van/vans', 'van/options', 'van/orders', 'van/orders/1',
    'van/sheets', 'van/sheets/1', 'van/reports/detail', 'van/reports/monthly', 'stock/options', 'stock/loose', 'stock/bale', 'conversions/options', 'conversions'].map((p) => ['GET', `/wms/${p}`]),
  ...['weighments', 'sale-orders', 'load-sheets', 'van/vans', 'van/orders', 'van/orders/1/billing', 'conversions'].map((p) => ['POST', `/wms/${p}`]),
  ...['load-sheets/1', 'van/vans/1', 'van/orders/1', 'van/sheets/1'].map((p) => ['PUT', `/wms/${p}`]),
  ...['weighments/1/dispatch', 'weighments/1/confirm'].map((p) => ['PATCH', `/wms/${p}`]),
  ...['sale-orders/1', 'weighments/1', 'load-sheets/1', 'van/vans/1', 'van/orders/1', 'van/sheets/1', 'conversions/1'].map((p) => ['DELETE', `/wms/${p}`]),
  ...['dashboard', 'configuration', 'locations', 'user-master', 'groups', 'items', 'group-items', 'bale-users', 'net-entry-items', 'business-partners', 'party-types', 'refresh',
    'material-rates', 'material-rates/partners', 'bills', 'reports/bills', 'reports/bills/legs', 'reports/stock', 'reports/stock/materials', 'reports/bale-conversions', 'reports/bales',
    'reports/bales/filters', 'reports/partywise', 'reports/partywise/filters', 'reports/partywise/download', 'reports/activity-log', 'delete-bale', 'delete-bale/materials',
    'reports/vehicle-transaction/download', 'reports/summary/download'].map((p) => ['GET', `/wms-trans/${p}`]),
  ...['user-master', 'groups', 'group-items', 'bale-users', 'net-entry-items', 'business-partners', 'refresh', 'material-rates/copy', 'bills/revoke'].map((p) => ['POST', `/wms-trans/${p}`]),
  ...['configuration/1', 'user-master/1', 'groups/1', 'group-items/1', 'bale-users/1', 'business-partners/1', 'material-rates', 'bills/1/bill-no'].map((p) => ['PUT', `/wms-trans/${p}`]),
  ...['configuration/1', 'user-master/1', 'groups/1', 'group-items/1', 'bale-users/1', 'net-entry-items/1', 'business-partners/1', 'delete-bale/1'].map((p) => ['DELETE', `/wms-trans/${p}`]),
];
cat = 'sign-in required';
for (const [m, p] of ENDPOINTS) await expect(`${m} ${p} without a token`, m, p, undefined, null, 401);
cat = 'forged token refused';
const forged = god.split('.').slice(0, 2).join('.') + '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
for (const [m, p] of ENDPOINTS) await expect(`${m} ${p} with a forged token`, m, p, undefined, forged, 401);

/* ------------------------------------------------------------ 2. roles */
cat = 'role permissions';
const NO_GODOWN = [
  ['POST', '/wms/sale-orders'], ['DELETE', '/wms/sale-orders/999999'], ['PATCH', '/wms/weighments/999999/confirm'], ['DELETE', '/wms/weighments/999999'],
  ['GET', '/wms/load-sheets'], ['GET', '/wms/load-sheets/1'], ['POST', '/wms/load-sheets'], ['PUT', '/wms/load-sheets/999999'], ['DELETE', '/wms/load-sheets/999999'],
  ['POST', '/wms/van/vans'], ['PUT', '/wms/van/vans/999999'], ['DELETE', '/wms/van/vans/999999'], ['DELETE', '/wms/van/orders/999999'], ['POST', '/wms/van/orders/999999/billing'],
  ['GET', '/wms/van/sheets'], ['GET', '/wms/van/sheets/1'], ['PUT', '/wms/van/sheets/999999'], ['DELETE', '/wms/van/sheets/999999'], ['GET', '/wms/van/reports/detail'], ['GET', '/wms/van/reports/monthly'],
  ['POST', '/wms/conversions'], ['DELETE', '/wms/conversions/999999'],
  ['GET', '/wms-trans/configuration'], ['GET', '/wms-trans/reports/partywise'], ['GET', '/wms-trans/reports/partywise/filters'], ['GET', '/wms-trans/reports/partywise/download'],
];
const ONLY_ADMIN_HEAD = [
  ['PUT', '/wms-trans/configuration/999999'], ['DELETE', '/wms-trans/configuration/999999'], ['GET', '/wms-trans/user-master'], ['POST', '/wms-trans/user-master'], ['PUT', '/wms-trans/user-master/999999'], ['DELETE', '/wms-trans/user-master/999999'],
  ['POST', '/wms-trans/groups'], ['PUT', '/wms-trans/groups/999999'], ['DELETE', '/wms-trans/groups/999999'], ['POST', '/wms-trans/group-items'], ['PUT', '/wms-trans/group-items/999999'], ['DELETE', '/wms-trans/group-items/999999'],
  ['POST', '/wms-trans/bale-users'], ['PUT', '/wms-trans/bale-users/999999'], ['DELETE', '/wms-trans/bale-users/999999'], ['POST', '/wms-trans/net-entry-items'], ['DELETE', '/wms-trans/net-entry-items/999999'],
  ['GET', '/wms-trans/business-partners'], ['POST', '/wms-trans/business-partners'], ['PUT', '/wms-trans/business-partners/999999'], ['DELETE', '/wms-trans/business-partners/999999'],
  ['GET', '/wms-trans/refresh'], ['POST', '/wms-trans/refresh'], ['GET', '/wms-trans/material-rates'], ['PUT', '/wms-trans/material-rates'], ['GET', '/wms-trans/material-rates/partners'], ['POST', '/wms-trans/material-rates/copy'],
  ['GET', '/wms-trans/bills'], ['POST', '/wms-trans/bills/revoke'], ['PUT', '/wms-trans/bills/999999/bill-no'], ['GET', '/wms-trans/delete-bale'], ['GET', '/wms-trans/delete-bale/materials'], ['DELETE', '/wms-trans/delete-bale/999999'],
];
for (const [m, p] of [...NO_GODOWN, ...ONLY_ADMIN_HEAD]) await expect(`godown ${m} ${p}`, m, p, undefined, god, 403);
for (const [m, p] of [...NO_GODOWN, ...ONLY_ADMIN_HEAD]) await expect(`location user ${m} ${p}`, m, p, undefined, loc, 403);
for (const [m, p] of ONLY_ADMIN_HEAD) await expect(`supervisor ${m} ${p}`, m, p, undefined, sup, 403);
for (const p of ['/audit-logs', '/audit-logs/options', '/audit-logs/export']) for (const [n, k] of [['head', head], ['supervisor', sup], ['godown', god]]) await expect(`${n} GET ${p}`, 'GET', p, undefined, k, 403);
for (const [m, p] of NO_GODOWN.filter(([m]) => m === 'GET')) { const r = await call(m, `${p}?from=${day(-30)}&to=${today}`, undefined, sup); t(`supervisor may ${m} ${p}`, r.s !== 401 && r.s !== 403 && r.s < 500, say(r)); }
t('user master user was created', mk.s === 201 && !!loc, say(mk));
await expect('inactive account cannot sign in', 'POST', '/auth/login', { username: 't_off', password: PW }, null, 403);

/* ------------------------------------------------------------ 3. ids that do not exist / are not numbers */
cat = 'bad record ids';
const BY_ID = ENDPOINTS.filter(([, p]) => /\/1(\/|$)/.test(p) && !p.startsWith('/audit'));
for (const [m, p] of BY_ID) {
  for (const id of ['999999999', 'abc', '-1', '1.5', "1'or'1", '99999999999999999999']) {
    const path = p.replace(/\/1(\/|$)/, `/${encodeURIComponent(id)}$1`);
    const r = await call(m, path, m === 'GET' || m === 'DELETE' ? undefined : {}, admin);
    t(`${m} ${path}`, refused(r), say(r));
  }
}

/* ------------------------------------------------------------ 4. broken request bodies */
cat = 'broken request bodies';
const WRITES = ENDPOINTS.filter(([m, p]) => (m === 'POST' || m === 'PUT' || m === 'PATCH') && !p.startsWith('/auth/logout') && p !== '/wms-trans/refresh');
for (const [m, p] of WRITES) {
  const path = p.replace(/\/1(\/|$)/, '/999999999$1');
  for (const [label, raw] of [['broken JSON', '{"a":'], ['a list', '[1,2,3]'], ['wrong types', '{"items":{"a":1},"from":5,"to":"x","ids":"1","rates":7,"name":{"x":1},"userName":["a"],"billNo":{},"currentPassword":{},"newPassword":[],"vehicleNumber":{},"partnerId":"abc","locationId":"zz","invNo":[]}']]) {
    const r = await call(m, path, undefined, admin, raw);
    t(`${m} ${path} ${label}`, refused(r), say(r));
  }
}

/* ------------------------------------------------------------ 5. hostile query strings */
cat = 'hostile query strings';
const READS = ENDPOINTS.filter(([m, p]) => m === 'GET' && !/\/\d+$/.test(p) && !p.startsWith('/auth'));
const HOSTILE = [
  'from=abc&to=xyz', 'from=2026-13-45&to=2026-02-31', 'from=2030-01-01&to=2020-01-01', "q=' OR 1=1 --&billNo=%25%27&vehicleNo=%5C",
  'from=2026-01-01&from=2026-02-01&to=2026-12-31&locationId=1&locationId=2', 'locationId=-5&page=-1&pageSize=999999&sort=password&dir=sideways', 'locationIds=a,b&itemIds=1);DROP&groupIds[]=x&materials[a]=1&asOf=never',
];
for (const [, p] of READS) {
  for (const q of HOSTILE) {
    const r = await call('GET', `${p}?${encodeURI(q).replace(/%25(27|5C)/g, '%$1')}`, undefined, admin);
    t(`GET ${p}?${q}`, r.s > 0 && r.s < 500, say(r));
  }
}

/* ------------------------------------------------------------ test data */
const material = (await one("SELECT name FROM wms_items WHERE name LIKE '2001-%' LIMIT 1")).name;
const material2 = (await one("SELECT name FROM wms_items WHERE name LIKE '3001-%' LIMIT 1")).name;
const itemId = (await one('SELECT id FROM wms_items WHERE name = ?', [material])).id;
const vendor = await one("SELECT id, party_name AS name FROM wms_business_partners WHERE party_type = 'Vendor' AND status = 'Active' LIMIT 1");
const customer = await one("SELECT id, party_name AS name FROM wms_business_partners WHERE party_type = 'Customer' AND status = 'Active' LIMIT 1");
const BH = 10;
const stockOf = async (name, locationId = BH) => {
  const r = await call('GET', `/wms-trans/reports/stock?locationId=${locationId}&material=${encodeURIComponent(name)}`, undefined, admin);
  return Math.round((r.d?.items || []).reduce((a, x) => a + x.quantity, 0) * 100) / 100;
};
let seq = 1000;
const vehicle = () => `TN 99 ZZ ${seq++}`;
const purchase = (extra = {}) => ({ vehicleNumber: vehicle(), transactionType: 'Purchase', locationType: 'Outside', weighbridge: 'Weighment One', partnerId: vendor.id, locationId: BH, grossWeight: 9000, tareWeight: 4000, items: [{ materialName: material }], ...extra });
const sale = (extra = {}) => purchase({ transactionType: 'Sales', partnerId: customer.id, ...extra });

/* ------------------------------------------------------------ 6. weighment validation */
cat = 'weighment validation';
const BAD_WEIGHMENTS = [
  ...['', '   ', null, {}, '<b>', 'A'.repeat(21), "TN'; DROP TABLE x;--", '-TN01', 'TN_01', 'TN.01'].map((v) => [`vehicle ${JSON.stringify(v)}`, { vehicleNumber: v }]),
  ...['', 'Buy', 'purchase', null, 5].map((v) => [`transaction type ${JSON.stringify(v)}`, { transactionType: v }]),
  ...['', 'Ship', null].map((v) => [`location type ${JSON.stringify(v)}`, { locationType: v }]),
  ...['', 'Weighment Nine', null].map((v) => [`weighbridge ${JSON.stringify(v)}`, { weighbridge: v }]),
  ...[0, -1, '', null, 'abc', true, [], 1e9, '1e400'].map((v) => [`gross ${JSON.stringify(v)}`, { grossWeight: v }]),
  ...[0, -1, '', null, 'abc', 9000, 9500, 1e9].map((v) => [`tare ${JSON.stringify(v)}`, { tareWeight: v }]),
  ...[0, -5, 100, 999999, 'abc'].map((v) => [`single material weight ${JSON.stringify(v)}`, { items: [{ materialName: material, materialWeight: v }] }]),
  ['no items', { items: [] }], ['items not a list', { items: 'x' }], ['101 items', { items: Array.from({ length: 101 }, () => ({ materialName: material, materialWeight: 1 })) }],
  ['material missing', { items: [{}] }], ['material unknown', { items: [{ materialName: 'NOT A MATERIAL' }] }], ['material too long', { items: [{ materialName: 'x'.repeat(200) }] }],
  ['two materials not adding up', { items: [{ materialName: material, materialWeight: 1 }, { materialName: material2, materialWeight: 1 }] }],
  ...[-1, 10000, 'abc'].map((v) => [`moisture ${v}`, { items: [{ materialName: material, moisture: v }] }]),
  ...[-1, 1e9, 'abc'].map((v) => [`rate ${v}`, { items: [{ materialName: material, rate: v }] }]),
  ['rate adjust below zero', { items: [{ materialName: material, rate: 5, rateAdjust: -2 }] }],
  ...[-1, 1.5, 'abc'].map((v) => [`bales ${v}`, { items: [{ materialName: material, bales: v }] }]),
  ['remarks too long', { remarks: 'x'.repeat(501) }], ['remarks with html', { remarks: '<script>' }], ['eway with symbols', { ewayBillNo: 'a;b' }], ['eway too long', { ewayBillNo: '1'.repeat(31) }],
  ['unknown partner', { partnerId: 99999999 }], ['partner text', { partnerId: 'abc' }], ['unknown location', { locationId: 99 }], ['location text', { locationId: 'x' }],
  ['unknown supervisor', { supervisorName: 'Nobody At All' }], ['unknown sale order', { saleOrderId: 99999999 }],
];
for (const [name, extra] of BAD_WEIGHMENTS) await expect(`purchase with ${name}`, 'POST', '/wms/weighments', purchase(extra), admin, 'refused');
await expect('sale without a customer', 'POST', '/wms/weighments', sale({ partnerId: undefined }), admin, 'refused');
await expect('sale larger than the stock', 'POST', '/wms/weighments', sale({ grossWeight: 999999, tareWeight: 1 }), admin, 409);

/* ------------------------------------------------------------ 7. purchase, sale, stock, bill lifecycle */
cat = 'weighment and stock flow';
const s0 = await stockOf(material);
const p1 = (await expect('purchase saved', 'POST', '/wms/weighments', purchase(), admin, 201)).d;
t('net = gross - tare', p1?.materialWeight == 5000, p1?.materialWeight);
t('bill number has BH/GP shape', /^BH\/GP\/\d{4}\/\d{5}$/.test(p1?.billNo), p1?.billNo);
t('single material carries the net', p1?.items?.[0]?.materialWeight == 5000, JSON.stringify(p1?.items));
t('bill keeps the partner', p1?.partnerId === vendor.id && p1?.partyName === vendor.name, p1?.partyName);
t('purchase adds stock', (await stockOf(material)) === s0 + 5000, await stockOf(material));
const sl = (await expect('sale saved', 'POST', '/wms/weighments', sale({ grossWeight: 5000, tareWeight: 4000 }), admin, 201)).d;
t('sale bill number has BH/DC shape', /^BH\/DC\//.test(sl?.billNo), sl?.billNo);
t('sale takes stock out', (await stockOf(material)) === s0 + 4000, await stockOf(material));
const found = await call('GET', `/wms/weighments?q=${encodeURIComponent(p1.billNo)}`, undefined, admin);
t('search by bill number finds it', found.d?.some((x) => x.id === p1.id), say(found));
for (const p of [`/wms-trans/reports/bills?from=${today}&to=${today}`, `/wms-trans/reports/bills?from=${today}&to=${today}&locationId=${BH}`]) {
  const r = await call('GET', p, undefined, admin);
  t(`bill shows in report ${p}`, r.d?.items?.some((x) => x.billNo === p1.billNo), say(r));
}
t('bill shows in Update Bill list', (await call('GET', `/wms-trans/bills?billNo=${encodeURIComponent(p1.billNo)}`, undefined, admin)).d?.items?.length === 1);
t('vehicle search ignores spaces', (await call('GET', `/wms-trans/bills?vehicleNo=${p1.vehicleNumber.replace(/ /g, '')}`, undefined, admin)).d?.items?.some((x) => x.id === p1.id));
t('dashboard answers', (await call('GET', '/wms-trans/dashboard', undefined, admin)).s === 200);
for (const [name, body] of [['no eway', {}], ['symbols', { ewayBillNo: 'a;b' }], ['bad date', { ewayBillNo: '123', dispatchedAt: 'never' }], ['future', { ewayBillNo: '123', dispatchedAt: '2035-01-01' }], ['before the bill', { ewayBillNo: '123', dispatchedAt: '2020-01-01' }]]) {
  await expect(`dispatch with ${name}`, 'PATCH', `/wms/weighments/${p1.id}/dispatch`, body, admin, 'refused');
}
await expect('dispatch saved', 'PATCH', `/wms/weighments/${p1.id}/dispatch`, { ewayBillNo: '1234567890' }, admin, 200);
await expect('confirm', 'PATCH', `/wms/weighments/${p1.id}/confirm`, {}, sup, 200);
await expect('confirm twice', 'PATCH', `/wms/weighments/${p1.id}/confirm`, {}, sup, 'refused');
await expect('dispatch on a confirmed bill', 'PATCH', `/wms/weighments/${p1.id}/dispatch`, { ewayBillNo: '1' }, admin, 409);
await expect('delete a confirmed bill', 'DELETE', `/wms/weighments/${p1.id}`, undefined, admin, 'refused');
const rv = await call('POST', '/wms-trans/bills/revoke', { ids: [p1.id] }, admin);
t('revoke', rv.d?.revoked === 1, say(rv));
await expect('revoke with nothing', 'POST', '/wms-trans/bills/revoke', { ids: [] }, admin, 400);
for (const [name, no] of [['empty', ''], ['wrong shape', 'ABC'], ['too long', 'BH/GP/2627/' + '1'.repeat(40)], ['other location', 'CH/GP/2627/00001'], ['html', '<b>'], ['already used', sl.billNo]]) {
  await expect(`bill no ${name}`, 'PUT', `/wms-trans/bills/${p1.id}/bill-no`, { billNo: no }, admin, 'refused');
}
await expect('delete sale', 'DELETE', `/wms/weighments/${sl.id}`, undefined, admin, 200);
await expect('delete sale again', 'DELETE', `/wms/weighments/${sl.id}`, undefined, admin, 404);
await expect('delete purchase', 'DELETE', `/wms/weighments/${p1.id}`, undefined, admin, 200);
t('deleting both bills restores the stock', (await stockOf(material)) === s0, await stockOf(material));
const p2 = (await call('POST', '/wms/weighments', purchase({ grossWeight: 5000.555, tareWeight: 4000.111 }), admin)).d;
t('decimals: gross - tare = net', p2 && Math.abs(p2.grossWeight - p2.tareWeight - p2.materialWeight) < 0.001, JSON.stringify([p2?.grossWeight, p2?.tareWeight, p2?.materialWeight]));
t('a deleted bill number is not reused', p2?.billNo !== p1.billNo && p2?.billNo !== sl.billNo, p2?.billNo);
const multi = (await call('POST', '/wms/weighments', purchase({ items: [{ materialName: material, materialWeight: 3000 }, { materialName: material2, materialWeight: 2000 }] }), admin)).d;
t('two materials on one bill', multi?.items?.length === 2, JSON.stringify(multi)?.slice(0, 100));
const van0 = await stockOf(material);
await call('POST', '/wms/weighments', purchase({ locationType: 'Van' }), admin);
t('a van purchase does not add stock before the van sheet', (await stockOf(material)) === van0);

/* ------------------------------------------------------------ 8. same moment */
cat = 'many people at once';
const many = await Promise.all(Array.from({ length: 12 }, () => call('POST', '/wms/weighments', purchase(), admin)));
t('12 purchases at once all save', many.every((r) => r.s === 201), many.map((r) => r.s).join());
t('...with 12 different bill numbers', new Set(many.map((r) => r.d?.billNo)).size === 12);
const same = purchase();
const dbl = await Promise.all([1, 2, 3, 4, 5].map(() => call('POST', '/wms/weighments', same, admin)));
t('double click saves one bill only', dbl.filter((r) => r.s === 201).length === 1 && dbl.every((r) => r.s === 201 || r.s === 409), dbl.map((r) => r.s).join());
const have = await stockOf(material2);
await call('POST', '/wms/weighments', purchase({ items: [{ materialName: material2 }], grossWeight: 1000, tareWeight: 500 }), admin);
const big = have + 500;
const race = await Promise.all([1, 2, 3].map(() => call('POST', '/wms/weighments', sale({ items: [{ materialName: material2 }], grossWeight: big + 100, tareWeight: 100 }), admin)));
t('three sales of the last stock: only one wins', race.filter((r) => r.s === 201).length === 1, race.map(say).join(' | '));
t('stock never goes below zero', (await stockOf(material2)) >= 0, await stockOf(material2));

/* ------------------------------------------------------------ 9. sale orders */
cat = 'sale orders';
const so = (extra = {}) => ({ partnerId: customer.id, orderDate: today, items: [{ materialName: material, qty: 100 }], ...extra });
for (const [name, extra] of [
  ['no customer', { partnerId: '' }], ['unknown customer', { partnerId: 99999999 }], ['no date', { orderDate: '' }], ['bad date', { orderDate: '2026-02-31' }], ['old date', { orderDate: '2001-01-01' }], ['far future', { orderDate: day(400) }],
  ['no items', { items: [] }], ['unknown material', { items: [{ materialName: 'NOPE', qty: 1 }] }], ['qty 0', { items: [{ materialName: material, qty: 0 }] }], ['qty negative', { items: [{ materialName: material, qty: -5 }] }],
  ['qty text', { items: [{ materialName: material, qty: 'ten' }] }], ['qty huge', { items: [{ materialName: material, qty: 1e12 }] }], ['same material twice', { items: [{ materialName: material, qty: 1 }, { materialName: material, qty: 2 }] }],
]) await expect(`sale order with ${name}`, 'POST', '/wms/sale-orders', so(extra), admin, 'refused');
const many_so = await Promise.all(Array.from({ length: 6 }, () => call('POST', '/wms/sale-orders', so(), admin)));
t('6 orders at once get 6 numbers', many_so.every((r) => r.s === 201) && new Set(many_so.map((r) => r.d?.orderNo)).size === 6, many_so.map(say).join(' | '));
const order = many_so[0].d;
const open = await call('GET', '/wms/sale-orders', undefined, admin);
t('order is listed open', open.d?.some((o) => o.id === order.id), say(open));
await expect('material not on the order', 'POST', '/wms/weighments', sale({ saleOrderId: order.id, items: [{ materialName: material2 }], allowShortage: true }), admin, 'refused');
const bills = await Promise.all([1, 2].map(() => call('POST', '/wms/weighments', sale({ saleOrderId: order.id, grossWeight: 4100, allowShortage: true }), admin)));
t('one order cannot be billed twice', bills.filter((r) => r.s === 201).length === 1, bills.map(say).join(' | '));
const soBill = bills.find((r) => r.s === 201)?.d;
t('the bill shows its order number', soBill?.saleOrderNo === order.orderNo, soBill?.saleOrderNo);
await expect('billed order cannot be deleted', 'DELETE', `/wms/sale-orders/${order.id}`, undefined, admin, 409);
await expect('delete the order bill', 'DELETE', `/wms/weighments/${soBill?.id}`, undefined, admin, 200);
t('...the order is open again', (await call('GET', '/wms/sale-orders', undefined, admin)).d?.some((o) => o.id === order.id));
await expect('delete the open order', 'DELETE', `/wms/sale-orders/${order.id}`, undefined, admin, 200);

/* ------------------------------------------------------------ 10. load sheet */
cat = 'load sheet';
const ls = (extra = {}) => ({ invNo: `T-${seq++}`, loadDate: today, lorryNo: 'TN 01 A 1', transportName: 'Test Transport', materialName: 'Paper', totalTonage: 20, deduction: 0.5, perTon: 1000, loadCharge: 500, secondWeighment: 0, lorryBal: 1000, ...extra });
for (const [name, extra] of [
  ['no invoice', { invNo: '' }], ['invoice html', { invNo: '<x>' }], ['invoice long', { invNo: '1'.repeat(41) }], ['no date', { loadDate: '' }], ['bad date', { loadDate: '2026-02-30' }], ['no lorry', { lorryNo: '' }], ['lorry symbols', { lorryNo: 'TN@1' }],
  ['no transport', { transportName: '' }], ['no material', { materialName: '' }], ['tonnage 0', { totalTonage: 0 }], ['tonnage text', { totalTonage: 'x' }], ['tonnage huge', { totalTonage: 1001 }], ['deduction = tonnage', { deduction: 20 }], ['deduction negative', { deduction: -1 }],
  ['rate negative', { perTon: -1 }], ['charge above total', { loadCharge: 999999 }], ['balance above advance', { lorryBal: 999999 }], ['account letters', { accountNumber: 'ABCDEFGH' }], ['bad IFSC', { ifscCode: 'XX' }], ['veh no text', { vehNo: 'abc' }],
  ['pay date before load', { balPayDate: day(-10) }],
]) await expect(`load sheet with ${name}`, 'POST', '/wms/load-sheets', ls(extra), admin, 'refused');
const sheetBody = ls();
const made = await expect('load sheet saved', 'POST', '/wms/load-sheets', sheetBody, admin, 201);
t('total = (20-0.5)x1000', Number(made.d?.totalAmount) === 19500, made.d?.totalAmount);
t('advance = total - load charge', Number(made.d?.lorryAdv) === 19000, made.d?.lorryAdv);
t('payable = advance - balance', Number(made.d?.advPayable) === 18000, made.d?.advPayable);
await expect('same invoice twice', 'POST', '/wms/load-sheets', sheetBody, admin, 409);
const twin = ls();
const twins = await Promise.all([1, 2, 3].map(() => call('POST', '/wms/load-sheets', twin, admin)));
t('same invoice at once saves one', twins.filter((r) => r.s === 201).length === 1, twins.map((r) => r.s).join());
await expect('update', 'PUT', `/wms/load-sheets/${made.d?.id}`, { ...sheetBody, perTon: 2000 }, admin, 200);
await expect('delete', 'DELETE', `/wms/load-sheets/${made.d?.id}`, undefined, admin, 200);

/* ------------------------------------------------------------ 11. van */
cat = 'van flow';
const vo = (extra = {}) => ({ locationId: BH, vehicleNumber: 'TN 01 VN 0001', vendorId: vendor.id, materialTypes: ['Box Items'], estimatedQty: 100, ...extra });
for (const [name, extra] of [['no godown', { locationId: '' }], ['no vehicle', { vehicleNumber: '' }], ['vehicle symbols', { vehicleNumber: 'a;b' }], ['no vendor', { vendorId: '' }], ['customer as vendor', { vendorId: customer.id }], ['unknown godown', { locationId: 99 }], ['qty negative', { estimatedQty: -1 }], ['qty text', { estimatedQty: 'x' }], ['loadmen 1.5', { loadmanCount: 1.5 }], ['driver long', { driverName: 'x'.repeat(81) }], ['html driver', { driverName: '<i>' }]]) {
  await expect(`van order with ${name}`, 'POST', '/wms/van/orders', vo(extra), admin, 'refused');
}
const orders = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/wms/van/orders', vo(), admin)));
t('5 van orders at once get 5 numbers', orders.every((r) => r.s === 201) && new Set(orders.map((r) => r.d?.poNo)).size === 5, orders.map(say).join(' | '));
const po = orders[0].d;
const mine = await call('POST', '/wms/van/orders', vo(), loc);
t('location user order is forced to own godown', mine.d?.locationId === 2, say(mine));
await expect('location user cannot read another godown order', 'GET', `/wms/van/orders/${po.id}`, undefined, loc, 404);
await expect('location user cannot edit another godown order', 'PUT', `/wms/van/orders/${po.id}`, vo(), loc, 404);
t('location user list is own godown only', (await call('GET', '/wms/van/orders', undefined, loc)).d?.every((o) => o.locationId === 2));
const billed = await Promise.all([1, 2].map(() => call('POST', `/wms/van/orders/${po.id}/billing`, {}, admin)));
t('one order gets one sheet', billed.filter((r) => r.s === 200).length === 1, billed.map(say).join(' | '));
const sheetId = billed.find((r) => r.s === 200)?.d?.sheetId;
await expect('edit a billed order', 'PUT', `/wms/van/orders/${po.id}`, vo(), admin, 409);
await expect('delete a billed order', 'DELETE', `/wms/van/orders/${po.id}`, undefined, admin, 409);
const vs = (extra = {}) => ({ sheetDate: today, odometerStart: 10, odometerEnd: 60, diesel: 500, items: [{ itemId, godownRate: 15, vanRate: 10, partyQty: 100, godownQty: 100, acceptedQty: 100 }], ...extra });
for (const [name, extra] of [
  ['odometer backwards', { odometerEnd: 1 }], ['negative diesel', { diesel: -1 }], ['text diesel', { diesel: 'x' }], ['bad date', { sheetDate: '2026-02-31' }], ['future date', { sheetDate: day(30) }], ['bad GST no', { gstNo: '123' }],
  ['unknown item', { items: [{ itemId: 99999999, acceptedQty: 1 }] }], ['no item id', { items: [{ acceptedQty: 1 }] }], ['item twice', { items: [{ itemId, acceptedQty: 1 }, { itemId, acceptedQty: 1 }] }], ['accepted above received', { items: [{ itemId, godownQty: 5, acceptedQty: 6 }] }], ['negative rate', { items: [{ itemId, vanRate: -1, acceptedQty: 1 }] }],
  ['submit with no items', { submit: true, items: [] }], ['submit with zero accepted', { submit: true, items: [{ itemId, acceptedQty: 0 }] }], ['submit without date', { submit: true, sheetDate: '' }],
]) await expect(`van sheet with ${name}`, 'PUT', `/wms/van/sheets/${sheetId}`, vs(extra), admin, 'refused');
await expect('van sheet draft with empty boxes', 'PUT', `/wms/van/sheets/${sheetId}`, vs({ diesel: '', food: '' }), admin, 200);
const v0 = await stockOf(material);
const sub = await expect('van sheet submitted', 'PUT', `/wms/van/sheets/${sheetId}`, vs({ submit: true }), admin, 200);
t('profit = godown cost - (van value + expenses)', sub.d?.totals?.profit === 0, JSON.stringify(sub.d?.totals));
t('submitted van sheet adds stock', (await stockOf(material)) === v0 + 100, await stockOf(material));
await expect('submitted sheet cannot change', 'PUT', `/wms/van/sheets/${sheetId}`, vs(), admin, 409);
t('sheet shows in detail report', (await call('GET', `/wms/van/reports/detail?from=${today}&to=${today}`, undefined, admin)).d?.length >= 1);
await expect('revoke sheet', 'DELETE', `/wms/van/sheets/${sheetId}`, undefined, admin, 200);
t('revoking takes the stock out again', (await stockOf(material)) === v0, await stockOf(material));
await expect('delete the reopened order', 'DELETE', `/wms/van/orders/${po.id}`, undefined, admin, 200);
for (const [name, body] of [['empty', {}], ['symbols', { vehicleNumber: 'a;b' }], ['long', { vehicleNumber: 'A'.repeat(41) }]]) await expect(`van master ${name}`, 'POST', '/wms/van/vans', body, admin, 'refused');
const vm = await expect('van added', 'POST', '/wms/van/vans', { vehicleNumber: 'TN 77 QQ 0001' }, admin, 201);
await expect('same van without spaces', 'POST', '/wms/van/vans', { vehicleNumber: 'tn77qq0001' }, admin, 400);
await expect('van removed', 'DELETE', `/wms/van/vans/${vm.d?.id}`, undefined, admin, 200);

/* ------------------------------------------------------------ 12. conversion */
cat = 'conversion';
const BALE = '1100-LOCAL BOX BALE';
const cvBody = (extra = {}) => ({ toMaterial: BALE, locationId: BH, items: [{ materialName: material, weight: 50 }], ...extra });
for (const [name, extra] of [['no target', { toMaterial: '' }], ['target not a bale', { toMaterial: material }], ['no rows', { items: [] }], ['no material', { items: [{ weight: 1 }] }], ['unknown material', { items: [{ materialName: 'NOPE', weight: 1 }] }], ['weight 0', { items: [{ materialName: material, weight: 0 }] }], ['weight negative', { items: [{ materialName: material, weight: -1 }] }], ['weight text', { items: [{ materialName: material, weight: 'x' }] }], ['weight huge', { items: [{ materialName: material, weight: 2e6 }] }], ['more than stock', { items: [{ materialName: material, weight: 999999 }] }], ['unknown location', { locationId: 99 }]]) {
  await expect(`conversion with ${name}`, 'POST', '/wms/conversions', cvBody(extra), admin, 'refused');
}
await call('POST', '/wms/weighments', purchase(), admin);
const c0 = await stockOf(material); const b0 = await stockOf(BALE);
const conv = await expect('conversion saved', 'POST', '/wms/conversions', cvBody(), admin, 201);
t('loose stock goes down', (await stockOf(material)) === c0 - 50, await stockOf(material));
t('bale stock goes up', (await stockOf(BALE)) === b0 + 50, await stockOf(BALE));
await expect('conversion deleted', 'DELETE', `/wms/conversions/${conv.d?.id}`, undefined, admin, 200);
t('deleting it restores both', (await stockOf(material)) === c0 && (await stockOf(BALE)) === b0);
// F4: the number of a deleted conversion is never handed to another one
const conv2 = await expect('conversion saved again', 'POST', '/wms/conversions', cvBody(), admin, 201);
t('F4: the deleted conversion number is not used again', conv2.d?.billNo && conv2.d.billNo !== conv.d?.billNo, `${conv.d?.billNo} then ${conv2.d?.billNo}`);
await call('DELETE', `/wms/conversions/${conv2.d?.id}`, undefined, admin);

/* ------------------------------------------------------------ 13. masters */
cat = 'masters';
const bp = (extra = {}) => ({ partyName: `FullTest Party ${seq++}`, partyType: 'Vendor', status: 'Active', ...extra });
for (const [name, extra] of [['no name', { partyName: '' }], ['only symbols', { partyName: '---' }], ['long name', { partyName: 'x'.repeat(151) }], ['html name', { partyName: '<b>x</b>' }], ['bad type', { partyType: 'Friend' }], ['bad status', { status: 'Maybe' }], ['bad phone', { contactNo: 'abc' }], ['short GSTIN', { gstin: '123' }], ['bad PAN', { panNo: '123' }], ['bad IFSC', { ifscCode: '1' }], ['bad account', { accountNo: 'abc' }], ['PAN not in GSTIN', { gstin: '29ABCDE1234F1Z5', panNo: 'ZZZZZ9999Z' }], ['unknown location', { locationId: 99 }]]) {
  await expect(`partner with ${name}`, 'POST', '/wms-trans/business-partners', bp(extra), admin, 'refused');
}
const pb = bp();
const party = await expect('partner saved', 'POST', '/wms-trans/business-partners', pb, admin, 201);
await expect('same partner again', 'POST', '/wms-trans/business-partners', pb, admin, 409);
const pid = party.d?.item?.id;
// the weighment vendor box offers only the signed-in location's series (10S.. for the default, Bhosari)
const offered = async (name) => (await call('GET', `/wms/partners?kind=vendor&q=${encodeURIComponent(name)}`, undefined, admin)).d?.map((x) => x.name) || [];
const series = bp({ partyName: `10S99 FullTest Vendor ${seq++}` });
await expect('series vendor saved', 'POST', '/wms-trans/business-partners', series, admin, 201);
t('new vendor of this location appears in the weighment search', (await offered(series.partyName)).includes(series.partyName));
t('a vendor without the location series is not offered', !(await offered(pb.partyName)).includes(pb.partyName));
const used = (await call('POST', '/wms/weighments', purchase({ partnerId: pid }), admin)).d;
await expect('type of a used partner cannot change', 'PUT', `/wms-trans/business-partners/${pid}`, { ...pb, partyType: 'Customer' }, admin, 409);
await expect('rename partner', 'PUT', `/wms-trans/business-partners/${pid}`, { ...pb, partyName: `${pb.partyName} New` }, admin, 200);
t('rename reaches the bill', (await call('GET', `/wms/weighments/${used.id}`, undefined, admin)).d?.partyName === `${pb.partyName} New`);
const delUsed = await call('DELETE', `/wms-trans/business-partners/${pid}`, undefined, admin);
t('partner on a bill is not lost', refused(delUsed) || (await call('GET', `/wms/weighments/${used.id}`, undefined, admin)).d?.partyName, say(delUsed));
for (const [name, body] of [['empty', {}], ['symbols', { name: '---' }], ['html', { name: '<a>' }], ['long', { name: 'x'.repeat(81) }]]) await expect(`group ${name}`, 'POST', '/wms-trans/groups', body, admin, 'refused');
const grp = await expect('group saved', 'POST', '/wms-trans/groups', { name: 'fulltest group' }, admin, 201);
await expect('same group again', 'POST', '/wms-trans/groups', { name: 'FULLTEST  GROUP' }, admin, 409);
await expect('group rename', 'PUT', `/wms-trans/groups/${grp.d?.item?.id}`, { name: 'fulltest group 2' }, admin, 200);
await expect('mapping to unknown group', 'POST', '/wms-trans/group-items', { groupId: 999999, itemId }, admin, 'refused');
await expect('mapping of unknown item', 'POST', '/wms-trans/group-items', { groupId: grp.d?.item?.id, itemId: 999999 }, admin, 'refused');
const mapped = await one('SELECT item_id AS i FROM wms_group_items LIMIT 1');
await expect('item already in another group', 'POST', '/wms-trans/group-items', { groupId: grp.d?.item?.id, itemId: mapped.i }, admin, 409);
await expect('group deleted', 'DELETE', `/wms-trans/groups/${grp.d?.item?.id}`, undefined, admin, [200, 409]);
for (const [name, body] of [['empty', {}], ['no location', { userName: 'abc' }], ['html', { userName: '<a>', locationId: 1 }], ['long', { userName: 'x'.repeat(81), locationId: 1 }]]) await expect(`bale user ${name}`, 'POST', '/wms-trans/bale-users', body, admin, 'refused');
const bu = await Promise.all([1, 2, 3, 4].map((i) => call('POST', '/wms-trans/bale-users', { userName: `ft bale ${i}`, locationId: 3 }, admin)));
t('4 bale users at once all save', bu.every((r) => r.s === 201), bu.map(say).join(' | '));
t('...with 4 different user numbers', new Set(bu.map((r) => r.d?.item?.userNo)).size === 4, bu.map((r) => r.d?.item?.userNo).join());
await expect('net entry unknown item', 'POST', '/wms-trans/net-entry-items', { itemId: 999999 }, admin, 'refused');
const already = await one('SELECT item_id AS i FROM wms_net_entry_items LIMIT 1');
if (already) await expect('net entry item twice', 'POST', '/wms-trans/net-entry-items', { itemId: already.i }, admin, 409);
const um = (extra = {}) => ({ userName: `ftuser${seq++}`, password: PW, locationId: 1, status: 'Active', ...extra });
for (const [name, extra] of [['no name', { userName: '' }], ['long name', { userName: 'x'.repeat(61) }], ['symbol name', { userName: 'a!b' }], ['no password', { password: '' }], ['short password', { password: 'a1' }], ['no digit', { password: 'abcdefghij' }], ['73 characters', { password: 'a1'.repeat(37) }], ['bad status', { status: 'x' }], ['no location', { locationId: '' }], ['main account name', { userName: 't_admin' }]]) {
  await expect(`user with ${name}`, 'POST', '/wms-trans/user-master', um(extra), admin, 'refused');
}
const rateScope = { locationId: BH, partnerType: 'Individual Items', transactionType: 'Purchase' };
for (const [name, extra] of [['negative rate', { rates: [{ itemId, rate: -1 }] }], ['huge rate', { rates: [{ itemId, rate: 1e9 }] }], ['text rate', { rates: [{ itemId, rate: 'x' }] }], ['unknown item', { rates: [{ itemId: 999999, rate: 1 }] }], ['no list', {}], ['bad location', { locationId: 99, rates: [] }], ['bad partner type', { partnerType: 'x', rates: [] }], ['bad transaction', { transactionType: 'x', rates: [] }], ['customer not chosen', { partnerType: 'Customer', rates: [] }]]) {
  await expect(`rates with ${name}`, 'PUT', '/wms-trans/material-rates', { ...rateScope, ...extra }, admin, 'refused');
}
await expect('rate saved', 'PUT', '/wms-trans/material-rates', { ...rateScope, rates: [{ itemId, rate: 12.5 }] }, admin, 200);
t('rate reads back', (await call('GET', `/wms-trans/material-rates?${new URLSearchParams(rateScope)}`, undefined, admin)).d?.items?.find((x) => x.itemId === itemId)?.rate === 12.5);
await expect('copy onto itself', 'POST', '/wms-trans/material-rates/copy', { from: rateScope, to: rateScope }, admin, 400);
await expect('rates copied', 'POST', '/wms-trans/material-rates/copy', { from: rateScope, to: { ...rateScope, transactionType: 'Sales' } }, admin, 200);
const machine = await one('SELECT id FROM wms_machines LIMIT 1');
if (machine) for (const [name, body] of [['empty', {}], ['long', { pcName: 'x'.repeat(81), weighmentSystem: 'a', location: 'b' }], ['html', { pcName: '<x>', weighmentSystem: '<y>', location: '<z>' }]]) await expect(`machine ${name}`, 'PUT', `/wms-trans/configuration/${machine.id}`, body, admin, 'refused');
await expect('delete reason missing for a bale', 'DELETE', '/wms-trans/delete-bale/1', {}, admin, 'refused');

/* ------------------------------------------------------------ 14. sign in, sign out, password */
cat = 'sign-in security';
for (const [name, body] of [['empty', {}], ['no password', { username: 'x' }], ['number', { username: 5, password: 5 }], ['huge', { username: 'x'.repeat(5000), password: 'y' }], ['injection', { username: "' OR '1'='1", password: "' OR '1'='1" }]]) await expect(`login ${name}`, 'POST', '/auth/login', body, null, 'refused');
const tries = [];
const lockName = `ft-locked-${Date.now()}`;
for (let i = 0; i < 7; i++) tries.push((await call('POST', '/auth/login', { username: lockName, password: 'wrong' })).s);
t('5 wrong passwords, then locked', tries.slice(0, 5).every((s) => s === 401) && tries[6] === 429, tries.join());
const k = await login('t_head');
await expect('sign out', 'POST', '/auth/logout', {}, k, 200);
await expect('token dead after sign out', 'GET', '/auth/me', undefined, k, 401);
const me = await call('GET', '/auth/me', undefined, admin);
t('no password hash is ever returned', !JSON.stringify(me.d).match(/password|\$2[aby]\$/i), JSON.stringify(me.d));
const userList = await call('GET', '/wms-trans/user-master', undefined, admin);
t('user list holds no hashes', !JSON.stringify(userList.d).match(/\$2[aby]\$/));

/* ------------------------------------------------------------ 15. same moment, other screens */
cat = 'races on other screens';
const burst = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const oneWins = (name, rs, ok = 201) => t(name, rs.filter((r) => r.s === ok).length === 1 && rs.every((r) => r.s < 500), rs.map((r) => r.s).join());
oneWins('same group at once', await burst(5, () => call('POST', '/wms-trans/groups', { name: 'ft race group' }, admin)));
oneWins('same van at once', await burst(5, () => call('POST', '/wms/van/vans', { vehicleNumber: 'TN 66 RR 0001' }, admin)));
oneWins('same van, different spacing, at once', await burst(6, (i) => call('POST', '/wms/van/vans', { vehicleNumber: i % 2 ? 'TN 55 RR 0001' : 'TN55RR0001' }, admin)));
const su = { userName: 'ftrace', password: PW, locationId: 1, status: 'Active' };
oneWins('same user at once', await burst(5, () => call('POST', '/wms-trans/user-master', su, admin)));
const rb = bp();
oneWins('same partner at once', await burst(5, () => call('POST', '/wms-trans/business-partners', rb, admin)));
const freeItem = await one('SELECT i.id FROM wms_items i LEFT JOIN wms_net_entry_items n ON n.item_id = i.id LEFT JOIN wms_group_items g ON g.item_id = i.id WHERE n.id IS NULL AND g.id IS NULL LIMIT 1');
if (freeItem) {
  oneWins('same net entry item at once', await burst(5, () => call('POST', '/wms-trans/net-entry-items', { itemId: freeItem.id }, admin)));
  const gs = (await call('GET', '/wms-trans/groups', undefined, admin)).d.items.slice(0, 4);
  oneWins('one item into 4 groups at once', await burst(4, (i) => call('POST', '/wms-trans/group-items', { groupId: gs[i].id, itemId: freeItem.id }, admin)));
}
const cq = (await call('POST', '/wms/weighments', purchase(), admin)).d;
const both = await Promise.all([call('PATCH', `/wms/weighments/${cq.id}/confirm`, {}, sup), call('DELETE', `/wms/weighments/${cq.id}`, undefined, sup)]);
const left = await one('SELECT status FROM wms_weighments WHERE id = ?', [cq.id]);
const entries = Number((await one('SELECT COUNT(*) AS n FROM wms_stock_entries WHERE note = ?', [`w:${cq.id}`])).n);
t('confirm and delete at once stay consistent', left ? entries > 0 : entries === 0, `${both.map((r) => r.s)} bill=${left?.status} stockRows=${entries}`);
const dels = (await call('POST', '/wms/weighments', purchase(), admin)).d;
oneWins('delete one bill five times at once', await burst(5, () => call('DELETE', `/wms/weighments/${dels.id}`, undefined, admin)), 200);

/* ------------------------------------------------------------ 16. stock can never go below zero */
cat = 'stock integrity';
const emptyItem = (await one("SELECT i.name FROM wms_items i WHERE i.name LIKE '5002-%' LIMIT 1")).name;
const drain = async () => { const have2 = await stockOf(emptyItem); if (have2 > 0) await call('POST', '/wms/weighments', sale({ items: [{ materialName: emptyItem }], grossWeight: have2 + 100, tareWeight: 100 }), admin); };
await drain();
const inBill = (await call('POST', '/wms/weighments', purchase({ items: [{ materialName: emptyItem }], grossWeight: 2000, tareWeight: 1000 }), admin)).d;
await call('POST', '/wms/weighments', sale({ items: [{ materialName: emptyItem }], grossWeight: 1800, tareWeight: 1000 }), admin);
const delSold = await call('DELETE', `/wms/weighments/${inBill.id}`, undefined, admin);
t('deleting a purchase whose material is already sold is stopped', refused(delSold) && (await stockOf(emptyItem)) >= 0, `${say(delSold)} stock=${await stockOf(emptyItem)}`);
await call('POST', '/wms/weighments', purchase({ items: [{ materialName: emptyItem }], grossWeight: 2000, tareWeight: 1000 }), admin);
await drain();
await call('POST', '/wms/weighments', purchase({ items: [{ materialName: emptyItem }], grossWeight: 1100, tareWeight: 1000 }), admin);
const mix = await Promise.all([
  call('POST', '/wms/conversions', { toMaterial: BALE, locationId: BH, items: [{ materialName: emptyItem, weight: 100 }] }, admin),
  call('POST', '/wms/weighments', sale({ items: [{ materialName: emptyItem }], grossWeight: 1100, tareWeight: 1000 }), admin),
]);
t('a sale and a conversion at once cannot use the same stock', mix.filter((r) => r.s === 201).length === 1 && (await stockOf(emptyItem)) >= 0, `${mix.map(say).join(' | ')} stock=${await stockOf(emptyItem)}`);
await call('POST', '/wms/weighments', purchase({ items: [{ materialName: emptyItem }], grossWeight: 1500, tareWeight: 1000 }), admin);
const cv1 = (await call('POST', '/wms/conversions', { toMaterial: BALE, locationId: BH, items: [{ materialName: emptyItem, weight: 500 }] }, admin)).d;
const bales = await stockOf(BALE);
const baleSale = await call('POST', '/wms/weighments', sale({ items: [{ materialName: BALE, bales: 1 }], grossWeight: bales + 100, tareWeight: 100 }), admin);
t('bales made by a conversion can be sold', baleSale.s === 201, say(baleSale) + ' stock=' + bales);
t('the saved bill keeps the number of bales', (await call('GET', `/wms/weighments/${baleSale.d?.id}`, undefined, admin)).d?.items?.[0]?.bales === 1);
t('bale materials are in the weighment material list', (await call('GET', '/wms/options', undefined, admin)).d?.materials?.some((m) => m.name === BALE));
await expect('a sale order can be raised for bales', 'POST', '/wms/sale-orders', so({ items: [{ materialName: BALE, qty: 10 }] }), admin, 201);
const delConv = await call('DELETE', `/wms/conversions/${cv1?.id}`, undefined, admin);
t('deleting a conversion whose bales are already sold is stopped', refused(delConv) && (await stockOf(BALE)) >= 0, `${say(delConv)} bales=${await stockOf(BALE)}`);

await drain();
const vpo = (await call('POST', '/wms/van/orders', vo(), admin)).d;
const vsid = (await call('POST', `/wms/van/orders/${vpo.id}/billing`, {}, admin)).d?.sheetId;
const emptyId = (await one('SELECT id FROM wms_items WHERE name = ?', [emptyItem])).id;
await call('PUT', `/wms/van/sheets/${vsid}`, { submit: true, sheetDate: today, items: [{ itemId: emptyId, godownRate: 1, vanRate: 1, godownQty: 200, acceptedQty: 200 }] }, admin);
await call('POST', '/wms/weighments', sale({ items: [{ materialName: emptyItem }], grossWeight: 250, tareWeight: 100 }), admin);
const rvk = await call('DELETE', `/wms/van/sheets/${vsid}`, undefined, admin);
t('revoking a van sheet whose material is already sold is stopped', rvk.s === 409 && (await stockOf(emptyItem)) >= 0, `${say(rvk)} stock=${await stockOf(emptyItem)}`);
await expect('...but it can be forced', 'DELETE', `/wms/van/sheets/${vsid}?force=1`, undefined, admin, 200);

/* ------------------------------------------------------------ 17. a godown user stays in their own location */
cat = 'own location only';
const other = (await call('POST', '/wms/weighments', purchase(), admin)).d; // a Bhosari bill
await expect('cannot open another location bill', 'GET', `/wms/weighments/${other.id}`, undefined, loc, 404);
await expect('cannot dispatch another location bill', 'PATCH', `/wms/weighments/${other.id}/dispatch`, { ewayBillNo: '1' }, loc, 404);
t('bill list is own location', (await call('GET', '/wms/weighments', undefined, loc)).d?.every((w) => w.billNo.startsWith('MV/')));
await expect('godown person cannot read the bill report', 'GET', `/wms-trans/reports/bills?from=${day(-400)}&to=${today}`, undefined, loc, 403);
await expect('a godown person cannot save a typed weight', 'POST', '/wms/weighments', purchase({ locationId: BH }), loc, 403);
// read off the bridge first, as the screen does (simulated in this run)
const photoToken = 'f'.repeat(32);
const read = async (leg, q) => (await call('GET', `/wms/weighbridge/reading?bridge=Weighment%20One&leg=${leg}&token=${photoToken}&${q}`, undefined, loc)).d?.weight;
const grossWeight = await read('Load', 'above=0');
const tareWeight = await read('Empty', `below=${grossWeight}`);
const lp = await call('POST', '/wms/weighments', purchase({ locationId: BH, grossWeight, tareWeight, photoToken }), loc);
t('their bill is saved at their own location', lp.d?.billNo?.startsWith('MV/'), say(lp));
for (const [name, path] of [['loose stock', `/wms/stock/loose?locationIds=${BH}`], ['bale stock', `/wms/stock/bale?locationIds=${BH}`], ['loose stock (all)', '/wms/stock/loose']]) {
  const r = await call('GET', path, undefined, loc);
  const rows = r.d?.items || r.d?.rows || (Array.isArray(r.d) ? r.d : []);
  t(`${name} shows own location only`, rows.every((x) => x.location === 'Madhavaram'), [...new Set(rows.map((x) => x.location))].join(', '));
}
await expect('godown person cannot read the stock report', 'GET', '/wms-trans/reports/stock', undefined, loc, 403);
await expect('godown person cannot open the dashboard', 'GET', '/wms-trans/dashboard', undefined, loc, 403);

/* ------------------------------------------------------------ result */
let pass = 0; let fail = 0;
console.log('\ncategory                         pass  fail');
for (const [c, r] of results) { console.log(c.padEnd(32), String(r.pass).padStart(4), String(r.fail).padStart(5)); pass += r.pass; fail += r.fail; }
console.log(`\n==== ${pass}/${pass + fail} passed, ${fail} failed ====`);
for (const f of failures) console.log('FAIL ' + f);
await pool.end();
