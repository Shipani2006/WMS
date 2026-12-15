/**
 * Loads PartyWise purchases, activity log lines and bales in stock (from the old WMS Trans reports).
 *   node database/import-more-data.js more-data.local.json
 * File shape: { partywise: [[date, locationId, vendor, group, material, qty, moisture], ...],
 *               activity: { "<locationId>": [ {col:value,...}, ... ] }, stockBales: { "<locationId>": [[baleNo, qrDate, weight, material], ...] } }
 * Safe to run again: rows that are already there are skipped.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { pool } from '../src/config/db.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node database/import-more-data.js file.json'); process.exit(1); }
const data = JSON.parse(readFileSync(file, 'utf8'));
const num = (v) => Number(String(v ?? '0').replace(/,/g, '')) || 0;

async function insertAll(sql, rows) {
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) { const [r] = await pool.query(sql, [rows.slice(i, i + 500)]); added += r.affectedRows; }
  return added;
}

// ---- PartyWise ----
const pw = (data.partywise || []).map(([d, loc, vendor, group, material, qty, moist]) => [d, loc, vendor.slice(0, 200), group, material, num(qty), num(moist)]);
const pwAdded = await insertAll('INSERT IGNORE INTO wms_trans_partywise (purchase_date, location_id, vendor_name, material_group, material_name, quantity, moisture) VALUES ?', pw);

// ---- Activity log ----
const stamp = (v) => { const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)$/.exec(v || ''); if (!m) return null; let h = Number(m[4]) % 12; if (m[6] === 'PM') h += 12; return `${m[3]}-${m[2]}-${m[1]} ${String(h).padStart(2, '0')}:${m[5]}:00`; };
const act = [];
for (const [loc, rows] of Object.entries(data.activity || {})) {
  const at = rows.findIndex((r) => Object.values(r).includes('Bill Number'));
  if (at < 0) continue;
  const c = {}; for (const [col, name] of Object.entries(rows[at])) c[name] = col;
  let bill = ''; let type = '';
  for (const r of rows.slice(at + 1)) {
    if (r[c['Bill Number']]) bill = r[c['Bill Number']];
    if (r[c['Transaction Type']]) type = r[c['Transaction Type']];
    const when = stamp(r[c['Date & Time']]);
    if (!when || !bill) continue;
    act.push([Number(loc), bill, type, r[c['Material Type']] || '', r[c['Material Name']] || '', num(r[c['Material Weight']]), (r[c['User Name']] || '').slice(0, 80), when]);
  }
}
const actAdded = await insertAll('INSERT IGNORE INTO wms_trans_activity (location_id, bill_no, transaction_type, material_type, material_name, material_weight, user_name, logged_at) VALUES ?', act);

// ---- Bales in stock: added to wms_trans_bales with status 'Stock' (a bale already there keeps its row) ----
const bales = [];
for (const [loc, list] of Object.entries(data.stockBales || {})) {
  for (const [no, qrDate, weight, material] of list) {
    const m = /^(\d{2})-(\d{2})-(\d{4})/.exec(qrDate || ''); if (!m) continue;
    bales.push([Number(loc), `${m[3]}-${m[2]}-${m[1]}`, '', no, qrDate, num(weight), material, 'Stock', '', '', null]);
  }
}
const baleAdded = await insertAll('INSERT IGNORE INTO wms_trans_bales (location_id, scanned_date, supervisor, bale_no, qr_date, weight, material_name, status, party_name, invoice_no, invoice_date) VALUES ?', bales);

console.log(`PartyWise read ${pw.length}, added ${pwAdded}. Activity read ${act.length}, added ${actAdded}. Stock bales read ${bales.length}, added ${baleAdded}.`);
await pool.end();
