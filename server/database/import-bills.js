/**
 * Loads weighment bills (JSON array from the old WMS Trans Summary report) into wms_trans_bills.
 *   node database/import-bills.js bills.json      (npm run db:import:bills -- bills.json)
 * Each item: { date:'YYYY-MM-DD', ptype, billNo, vehicle, party, load, empty, net, status }.
 * Safe to run again: bills already there are skipped (bill_no is unique).
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { pool } from '../src/config/db.js';

// Bill-number prefix -> wms_locations.id
const PREFIX = { CH: 1, MV: 2, KD: 3, PD: 4, CO: 5, HA: 6, TJ: 7, DA: 8, WG: 9, BH: 10, HY: 11 };

const file = process.argv[2];
if (!file) { console.error('Usage: node database/import-bills.js bills.json'); process.exit(1); }
const list = JSON.parse(readFileSync(file, 'utf8'));
const unknown = new Set();
const rows = list.map((b) => {
  const prefix = String(b.billNo).slice(0, 2);
  if (!PREFIX[prefix]) unknown.add(prefix);
  return [b.billNo, PREFIX[prefix] || null, b.date, b.ptype, b.vehicle || '', (b.party || '').slice(0, 200), Number(b.load) || 0, Number(b.empty) || 0, Number(b.net) || 0, b.status === 'Open' ? 'Open' : 'Closed'];
});
let added = 0;
for (let i = 0; i < rows.length; i += 500) {
  const [r] = await pool.query('INSERT IGNORE INTO wms_trans_bills (bill_no, location_id, bill_date, p_type, vehicle_no, party_name, load_weight, empty_weight, net_weight, status) VALUES ?', [rows.slice(i, i + 500)]);
  added += r.affectedRows;
}
console.log(`Read ${rows.length}, added ${added}, skipped ${rows.length - added}.${unknown.size ? ` Unknown prefixes (no location): ${[...unknown].join(', ')}` : ''}`);
await pool.end();
