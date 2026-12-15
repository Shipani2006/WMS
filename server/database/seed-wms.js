/**
 * Seeds WMS reference data (godowns, items, demo partners, rates) and WMS demo users.
 *
 *   npm run db:seed:wms
 *
 * Safe to run again. Partners are FICTIONAL demo names; real masters come later.
 * Codes marked provisional were not confirmed by the client yet.
 */
import bcrypt from 'bcryptjs';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ROLES, ROLE_NAMES } from '../src/config/roles.js';

const GODOWNS = [
  ['Cheemasandra-Bangalore', 'CS', '4S', 1], ['Madhavaram', 'MD', '2S', 1], ['Kundrathur', 'KD', '1S', 0],
  ['Puducherry', 'PD', '3S', 0], ['Coimbatore', 'CO', '5S', 0], ['Harlur-Bangalore', 'HA', '6S', 0],
  ['Thanjavur', 'TJ', '7S', 0], ['Dasanapura-Bangalore', 'DP', '8S', 1], ['Wagholi-Pune', 'WG', '9S', 1],
  ['Bhosari-Pune', 'BH', null, 1], ['Hyderabad', 'HY', null, 1],
];
const LOOSE = [['1001', 'LOCAL BOX', 'LOCAL BOX', '1100'], ['1005', 'ONE SIDE BOX', 'LOCAL BOX', '1600'], ['1006', 'CORE', 'LOCAL BOX', '1200'],
  ['2001', 'WHITE RECORD', 'WHITE RECORD', '2100'], ['3001', 'OLD NEWS PAPER', 'OLD NEWS PAPER', '3100'], ['4001', 'NOTE BOOK', 'NOTE BOOK', '4100'], ['5002', 'ROUGH', null, null]];
const BALE = [['1100', 'LOCAL BOX BALE'], ['1200', 'CORE BALE'], ['1300', 'HM BALE'], ['1400', 'MOISTURE BALE'], ['1500', 'CB BALE'], ['1600', 'ONE SIDE BOX BALE'],
  ['2100', 'TW BALE'], ['2200', 'PW BALE'], ['2300', 'NW BALE'], ['2400', 'UW BALE'], ['2500', 'TEXTBOOK BALE'], ['3100', 'OLD NEWSPAPER BALE'], ['3200', 'MAGAZINE BALE'],
  ['4100', 'NOTE BOOK BALE'], ['5100', 'COLOUR RECORD/SIZE BALE'], ['6100', 'SACK KRAFT BALE'], ['7100', 'RAFFIA BALE'], ['7200', 'MLP BALE'], ['8100', 'NO 1 JELLY BALE'],
  ['8200', 'SCAN BOARD BALE'], ['8300', 'DUPLEX BALE']];
const VENDORS = ['SRI RAM TRADERS', 'KAVERI PAPER MART', 'MURUGAN SCRAPS', 'LAKSHMI WASTE PAPER', 'NATIONAL RECYCLE', 'GANESH ENTERPRISES'];
const CUSTOMERS = ['SAMPLE PAPER MILL A', 'SAMPLE PAPER MILL B', 'SAMPLE KRAFT MILLS', 'SAMPLE BOARD MILLS'];
const BASE_RATE = { 1001: 13, 1005: 14.5, 1006: 12, 2001: 19, 3001: 16, 4001: 17, 5002: 9 };

async function seedMaster() {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM wms_godowns');
  for (const [name, code, vp, prov] of GODOWNS) {
    await pool.query('INSERT IGNORE INTO wms_godowns (name, code, van_prefix, is_provisional) VALUES (?,?,?,?)', [name, code, vp, prov]);
  }
  for (const [code, name, grp, bale] of LOOSE) {
    await pool.query('INSERT IGNORE INTO wms_items (code, name, grp, kind, bale_code) VALUES (?,?,?,?,?)', [code, name, grp, 'loose', bale]);
  }
  for (const [code, name] of BALE) {
    await pool.query("INSERT IGNORE INTO wms_items (code, name, kind) VALUES (?,?,'bale')", [code, name]);
  }
  if (n > 0) return console.log('[seed-wms] Master data already present - partners and rates left as they are.');

  const [gds] = await pool.query('SELECT id FROM wms_godowns ORDER BY id');
  gds.forEach(() => {});
  for (const [i, g] of gds.entries()) {
    for (let k = 0; k < 3; k++) {
      await pool.query("INSERT INTO wms_partners (name, type, godown_id, code, gst_type) VALUES (?, 'Vendor', ?, ?, 'business_none')",
        [`${VENDORS[(i * 3 + k) % VENDORS.length]} (DEMO)`, g.id, `V${g.id}${k + 1}`]);
    }
  }
  for (const [i, c] of CUSTOMERS.entries()) {
    await pool.query("INSERT INTO wms_partners (name, type, godown_id, code, gstin, gst_type) VALUES (?, 'Customer', NULL, ?, ?, 'business_gst')", [`${c} (DEMO)`, `C${i + 1}`, `33DEMO${1000 + i}Z5`]);
  }
  for (const [code, rate] of Object.entries(BASE_RATE)) {
    await pool.query("INSERT INTO wms_rates (item_code, partner_type, godown_id, rate) VALUES (?, 'Vendor', NULL, ?)", [code, rate]);
  }
  for (const [code] of BALE.slice(0, 8)) {
    await pool.query("INSERT INTO wms_rates (item_code, partner_type, godown_id, rate) VALUES (?, 'Customer', NULL, 18)", [code]);
  }
  console.log('[seed-wms] Godowns, items, demo partners and rates created.');
}

async function seedUsers() {
  const [roleRows] = await pool.query('SELECT id, code FROM roles');
  const roleIds = Object.fromEntries(roleRows.map((r) => [r.code, r.id]));
  for (const [code, name] of Object.entries(ROLE_NAMES)) {
    if (!roleIds[code]) {
      const [r] = await pool.query('INSERT INTO roles (code, name) VALUES (?, ?)', [code, name]);
      roleIds[code] = r.insertId;
    }
  }
  const [kd] = await pool.query("SELECT id FROM wms_godowns WHERE code = 'KD'");
  const users = [
    { name: 'Head Office', username: 'head', role: ROLES.HEAD, godown: null },
    { name: 'Supervisor KD', username: 'su_kd', role: ROLES.SUPERVISOR, godown: kd[0].id },
    { name: 'Godown User KD', username: 'gp_kd', role: ROLES.GODOWN, godown: kd[0].id },
  ];
  const hash = await bcrypt.hash(env.seed.adminPassword, 10);
  for (const u of users) {
    const [r] = await pool.query('INSERT IGNORE INTO users (name, username, password_hash, role_id, godown_id, is_active) VALUES (?,?,?,?,?,1)',
      [u.name, u.username, hash, roleIds[u.role], u.godown]);
    console.log(`[seed-wms] User "${u.username}" ${r.affectedRows ? 'created' : 'already exists'}.`);
  }
}

async function run() {
  try { await seedMaster(); await seedUsers(); console.log('[seed-wms] Done.'); } finally { await pool.end(); }
}
run().catch((e) => { console.error(`[seed-wms] Failed: ${e.message}`); process.exit(1); });
