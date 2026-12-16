/**
 * Imports business partners (vendors / customers) from a CSV file.
 *
 *   npm run db:import:parties -- path/to/partners.csv
 *
 * The first row must be the column names (any order, upper or lower case, spaces ignored):
 *   PartyName, PartyType, Location, ContactNo, Address, GSTIN, PanNo, CustomerName, AccountNo, IFSC, BankName, Branch, Status
 * PartyName and PartyType are needed; the rest may be empty or missing. A location that does not exist yet is created.
 * Safe to run again: a party that already exists at that location is skipped.
 * Keep the CSV out of git (name it *.local.csv in database/data/): it holds bank details.
 */
import fs from 'node:fs';
import { pool } from '../src/config/db.js';

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('Usage: npm run db:import:parties -- <file.csv>'); process.exit(1); }

/** Small CSV reader: handles quotes, commas and line breaks inside quotes. */
function parseCsv(textIn) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  const text = textIn.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const ALIASES = {
  partyname: 'partyName', partytype: 'partyType', location: 'location', locationname: 'location', contactno: 'contactNo', contact: 'contactNo',
  address: 'address', gstin: 'gstin', panno: 'panNo', pan: 'panNo', customername: 'customerName', accountno: 'accountNo', accountnumber: 'accountNo',
  ifsc: 'ifscCode', ifsccode: 'ifscCode', bankname: 'bankName', branch: 'branch', status: 'status',
};
const norm = (h) => h.toLowerCase().replace(/[^a-z]/g, '');
const clip = (v, n) => (v || '').trim().replace(/\s+/g, ' ').slice(0, n) || null;

try {
  const [head, ...body] = parseCsv(fs.readFileSync(file, 'utf8'));
  const cols = head.map((h) => ALIASES[norm(h)]);
  if (!cols.includes('partyName') || !cols.includes('partyType')) throw new Error('The CSV needs PartyName and PartyType columns.');

  const [locs] = await pool.query('SELECT id, name FROM wms_locations');
  const locId = Object.fromEntries(locs.map((l) => [l.name.toLowerCase(), l.id]));
  const rows = []; let bad = 0;
  for (const r of body) {
    const o = {}; cols.forEach((k, i) => { if (k) o[k] = r[i] ?? ''; });
    if (!clip(o.partyName, 150) || !clip(o.partyType, 30)) { bad += 1; continue; }
    const loc = clip(o.location, 80);
    if (loc && !locId[loc.toLowerCase()]) {
      locId[loc.toLowerCase()] = (await pool.query('INSERT INTO wms_locations (name) VALUES (?)', [loc]))[0].insertId;
    }
    rows.push([clip(o.partyName, 150), clip(o.partyType, 30), clip(o.contactNo, 30), loc ? locId[loc.toLowerCase()] : null, clip(o.address, 500),
      clip(o.gstin, 20)?.toUpperCase() ?? null, clip(o.panNo, 15)?.toUpperCase() ?? null, clip(o.customerName, 120), clip(o.accountNo, 40),
      clip(o.ifscCode, 15)?.toUpperCase() ?? null, clip(o.bankName, 80), clip(o.branch, 80), /^inactive$/i.test((o.status || '').trim()) ? 'Inactive' : 'Active']);
  }

  let added = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const [res] = await pool.query(
      'INSERT IGNORE INTO wms_business_partners (party_name, party_type, contact_no, location_id, address, gstin, pan_no, customer_name, account_no, ifsc_code, bank_name, branch, status) VALUES ?',
      [rows.slice(i, i + 500)]
    );
    added += res.affectedRows;
  }
  console.log(`[import-parties] ${rows.length} row(s) read: ${added} added, ${rows.length - added} already there, ${bad} skipped (no name or type).`);
} catch (e) {
  console.error(`[import-parties] Failed: ${e.message}`); process.exitCode = 1;
} finally {
  await pool.end();
}
