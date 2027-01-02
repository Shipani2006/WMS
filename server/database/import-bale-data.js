/**
 * Loads stock, bale conversions and bales (from the old WMS Trans reports) into the wms_trans_* tables.
 *   node database/import-bale-data.js bale-data.local.json
 * File shape: { conv: { "<locationId>": [ {col:value,...}, ... ] }, bale: { ... }, stock: { ... } }, each row being the cells of
 * one report row keyed by their column number. The header row of each report says which column is which.
 * Safe to run again: stock is replaced, conversions and bales already there are skipped.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { pool } from '../src/config/db.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node database/import-bale-data.js file.json'); process.exit(1); }
const data = JSON.parse(readFileSync(file, 'utf8'));

const num = (v) => Number(String(v ?? '0').replace(/,/g, '')) || 0;
const date = (v) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

/** Finds the header row (first row containing `first`), returns { colOf(name), rows after it }. */
function table(rows, first) {
  const at = rows.findIndex((r) => Object.values(r).includes(first));
  if (at < 0) return null;
  const colOf = {};
  for (const [c, v] of Object.entries(rows[at])) colOf[v] = Number(c);
  return { colOf, rows: rows.slice(at + 1) };
}
async function insertAll(sql, rows) {
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) { const [r] = await pool.query(sql, [rows.slice(i, i + 500)]); added += r.affectedRows; }
  return added;
}

// ---- Stock: replaced for each location in the file ----
let stockRows = 0;
for (const [loc, rows] of Object.entries(data.stock || {})) {
  const t = table(rows, 'Material Name'); if (!t) continue;
  const list = t.rows.filter((r) => r[t.colOf['Quantity']] !== undefined && r[t.colOf['Material Name']]).map((r) => [Number(loc), r[t.colOf['Material Name']], num(r[t.colOf['Quantity']])]);
  await pool.query('DELETE FROM wms_trans_stock WHERE location_id = ?', [Number(loc)]);
  if (list.length) await insertAll('INSERT INTO wms_trans_stock (location_id, material_name, quantity) VALUES ?', list);
  stockRows += list.length;
}

// ---- Bale conversions ----
const conv = [];
for (const [loc, rows] of Object.entries(data.conv || {})) {
  const t = table(rows, 'Sno'); if (!t) continue; const c = t.colOf;
  for (const r of t.rows) { const d = date(r[c['Bill Date']]); if (!r[c['Bill No']] || !d) continue;
    conv.push([r[c['Bill No']], Number(loc), d, r[c['From Material Name']] || '', r[c['To Material Name']] || '', Math.round(num(r[c['Bale Count']])), num(r[c['Weight']]), r[c['Status']] === 'Open' ? 'Open' : 'Closed']); }
}
const convAdded = await insertAll('INSERT IGNORE INTO wms_trans_bale_conversions (bill_no, location_id, bill_date, from_material, to_material, bale_count, weight, status) VALUES ?', conv);

// ---- Bales ----
const bales = [];
for (const [loc, rows] of Object.entries(data.bale || {})) {
  const t = table(rows, 'Scanned Date'); if (!t) continue; const c = t.colOf;
  for (const r of t.rows) { const d = date(r[c['Scanned Date']]); if (!d || !r[c['Bale No']]) continue;
    bales.push([Number(loc), d, r[c['Supervisor Name']] || '', r[c['Bale No']], r[c['Qr Date']] || '', num(r[c['Weight']]), r[c['Material Name']] || '', r[c['Status']] || '', (r[c['Party Name']] || '').slice(0, 200), r[c['Invoice No']] || '', date(r[c['Invoice Date']])]); }
}
const baleAdded = await insertAll('INSERT IGNORE INTO wms_trans_bales (location_id, scanned_date, supervisor, bale_no, qr_date, weight, material_name, status, party_name, invoice_no, invoice_date) VALUES ?', bales);

console.log(`Stock rows ${stockRows}. Conversions read ${conv.length}, added ${convAdded}. Bales read ${bales.length}, added ${baleAdded}.`);
await pool.end();
