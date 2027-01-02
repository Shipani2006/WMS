/** WMS Trans > Masters > Business Partner: vendors / customers (table wms_business_partners). The list is paged by the server. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { withKeyLock } from '../../utils/keyedLock.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

export const PARTY_TYPES = ['Vendor', 'Customer'];
const STATUSES = ['Active', 'Inactive'];

const SELECT = `
  SELECT p.id, p.party_name AS partyName, p.party_type AS partyType, p.contact_no AS contactNo,
         p.location_id AS locationId, l.name AS locationName, p.address, p.gstin, p.pan_no AS panNo,
         p.customer_name AS customerName, p.account_no AS accountNo, p.ifsc_code AS ifscCode,
         p.bank_name AS bankName, p.branch, p.status
    FROM wms_business_partners p LEFT JOIN wms_locations l ON l.id = p.location_id`;

// What the table can be sorted by (the key of a column -> the SQL it sorts on).
const SORTS = {
  partyName: 'p.party_name', partyType: 'p.party_type', locationName: 'l.name', contactNo: 'p.contact_no',
  customerName: 'p.customer_name', accountNo: 'p.account_no', status: 'p.status',
};

const text = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const orNull = (v) => v || null;
const fieldError = (errors, status = 400) => new AppError('Check the highlighted fields.', status, { errors });

export async function listParties({ page, pageSize, search, sort, dir, type }) {
  const size = [10, 25, 50, 100].includes(Number(pageSize)) ? Number(pageSize) : 10;
  const offset = (Math.min(1_000_000, Math.max(1, Math.trunc(Number(page)) || 1)) - 1) * size;
  const q = text(search || '', 100);
  const only = ['Vendor', 'Customer'].includes(type) ? type : '';
  const conditions = [
    ...(only ? ['p.party_type = ?'] : []),
    ...(q ? ['(p.party_name LIKE ? OR p.party_type LIKE ? OR l.name LIKE ? OR p.contact_no LIKE ? OR p.customer_name LIKE ? OR p.account_no LIKE ?)'] : []),
  ];
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const args = [...(only ? [only] : []), ...(q ? Array(6).fill(`%${q.replace(/[\\%_]/g, '\\$&')}%`) : [])];
  const order = `${SORTS[sort] || 'p.party_name'} ${dir === 'desc' ? 'DESC' : 'ASC'}, p.id`;

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM wms_business_partners p LEFT JOIN wms_locations l ON l.id = p.location_id ${where}`, args);
  const [rows] = await pool.query(`${SELECT} ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, size, offset]);
  return { items: rows, total };
}

async function get(id) {
  const [[row]] = await pool.query(`${SELECT} WHERE p.id = ?`, [Number(id)]);
  if (!row) throw new AppError('Business partner not found.', 404);
  return row;
}

const LIMITS = { partyName: 150, partyType: 30, contactNo: 30, address: 500, gstin: 20, panNo: 15, customerName: 120, accountNo: 40, ifscCode: 15, bankName: 80, branch: 80 };

async function clean(body) {
  const errors = {};
  // Too-long text and HTML are refused, never cut short or stored.
  for (const [k, max] of Object.entries(LIMITS)) {
    const raw = typeof body[k] === 'string' ? body[k].trim().replace(/\s+/g, ' ') : '';
    if (raw.length > max) errors[k] = `Keep it under ${max} characters`;
    else if (/[<>]/.test(raw)) errors[k] = 'Remove < and > characters';
  }
  const v = {
    partyName: text(body.partyName, 150), partyType: text(body.partyType, 30), contactNo: text(body.contactNo, 30),
    address: text(body.address, 500), gstin: text(body.gstin, 20).toUpperCase(), panNo: text(body.panNo, 15).toUpperCase(),
    customerName: text(body.customerName, 120), accountNo: text(body.accountNo, 40), ifscCode: text(body.ifscCode, 15).toUpperCase(),
    bankName: text(body.bankName, 80), branch: text(body.branch, 80), status: body.status || 'Active', locationId: null,
  };
  if (!v.partyName) errors.partyName = 'Party name is required';
  else if (!/[\p{L}\p{N}]/u.test(v.partyName)) errors.partyName = 'Party name needs a letter or a digit';
  if (!PARTY_TYPES.includes(v.partyType)) errors.partyType = 'Choose a party type';
  if (!STATUSES.includes(v.status)) errors.status = 'Choose a status';
  if (v.contactNo && !/^[0-9+()\-\s]{6,30}$/.test(v.contactNo)) errors.contactNo = 'Enter a valid contact number';
  if (v.gstin && !/^[0-9A-Z]{15}$/.test(v.gstin)) errors.gstin = 'GSTIN has 15 letters and digits';
  if (v.panNo && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v.panNo)) errors.panNo = 'PAN looks like ABCDE1234F';
  if (v.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.ifscCode)) errors.ifscCode = 'IFSC looks like SBIN0001234';
  if (v.accountNo && !/^[0-9]{6,40}$/.test(v.accountNo)) errors.accountNo = 'Account number is 6 to 40 digits';
  // characters 3 to 12 of a GSTIN are the holder's PAN
  if (v.gstin && v.panNo && !errors.gstin && !errors.panNo && v.gstin.slice(2, 12) !== v.panNo) errors.panNo = 'PAN does not match the GSTIN';
  if (body.locationId) {
    const [[loc]] = await pool.query('SELECT id FROM wms_locations WHERE id = ?', [Number(body.locationId) || 0]);
    if (!loc) errors.locationId = 'Choose a location'; else v.locationId = loc.id;
  }
  if (Object.keys(errors).length) throw fieldError(errors);
  return v;
}

const values = (v) => [v.partyName, v.partyType, orNull(v.contactNo), v.locationId, orNull(v.address), orNull(v.gstin), orNull(v.panNo),
  orNull(v.customerName), orNull(v.accountNo), orNull(v.ifscCode), orNull(v.bankName), orNull(v.branch), v.status];

const FIELDS = ['partyName', 'partyType', 'contactNo', 'locationName', 'address', 'gstin', 'panNo', 'customerName', 'accountNo', 'ifscCode', 'bankName', 'branch', 'status'];
const snapshot = (p) => Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? null]));

const audit = (req, action, summary, p, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_business_partners', recordId: p.id, recordLabel: p.partyName, oldValues, newValues });

const dup = (e) => { if (e.code === 'ER_DUP_ENTRY') throw fieldError({ partyName: 'This party already exists at this location' }, 409); throw e; };

/** The database key cannot stop two parties with no location, so this checks it (ignoring one id when editing). */
async function checkNotDuplicate(v, exceptId = 0) {
  const [[hit]] = await pool.query('SELECT id FROM wms_business_partners WHERE party_name = ? AND location_id <=> ? AND id <> ? LIMIT 1', [v.partyName, v.locationId, exceptId]);
  if (hit) throw fieldError({ partyName: 'This party already exists at this location' }, 409);
}

const COLUMNS = 'party_name, party_type, contact_no, location_id, address, gstin, pan_no, customer_name, account_no, ifsc_code, bank_name, branch, status';

export async function createParty(req, body) {
  return withKeyLock(`bp:${String(body?.partyName ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`, () => createPartyNow(req, body));
}

async function createPartyNow(req, body) {
  const v = await clean(body);
  await checkNotDuplicate(v);
  try {
    const [res] = await pool.query(`INSERT INTO wms_business_partners (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, values(v));
    const p = await get(res.insertId);
    await audit(req, 'created', `Created business partner ${p.partyName}`, p, null, snapshot(p));
    return p;
  } catch (e) { return dup(e); }
}

export async function updateParty(req, id, body) {
  return withKeyLock(`bp:${String(body?.partyName ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`, () => updatePartyNow(req, id, body));
}

async function updatePartyNow(req, id, body) {
  const before = await get(id);
  const v = await clean(body);
  if (v.partyType !== before.partyType) {
    const [[used]] = await pool.query('SELECT (SELECT COUNT(*) FROM wms_weighments WHERE partner_id = ?) + (SELECT COUNT(*) FROM wms_van_orders WHERE partner_id = ?) AS c', [before.id, before.id]);
    if (Number(used.c) > 0) throw fieldError({ partyType: 'This party is already on bills. Its type cannot be changed.' }, 409);
  }
  await checkNotDuplicate(v, before.id);
  try {
    await pool.query(
      `UPDATE wms_business_partners SET party_name=?, party_type=?, contact_no=?, location_id=?, address=?, gstin=?, pan_no=?, customer_name=?, account_no=?, ifsc_code=?, bank_name=?, branch=?, status=? WHERE id=?`,
      [...values(v), before.id]
    );
  } catch (e) { return dup(e); }
  // bills keep a copy of the party name: keep it the same as the master
  if (v.partyName !== before.partyName) {
    await pool.query('UPDATE wms_weighments SET party_name = ? WHERE partner_id = ?', [v.partyName, before.id]);
    // the old software's rows know the party only by name; left alone if another party still has that name
    const [[twin]] = await pool.query('SELECT 1 AS x FROM wms_business_partners WHERE party_name = ? AND id <> ? LIMIT 1', [before.partyName, before.id]);
    if (!twin) {
      for (const [table, column] of [['wms_trans_bills', 'party_name'], ['wms_trans_partywise', 'vendor_name'], ['wms_trans_bales', 'party_name']]) {
        await pool.query(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [v.partyName, before.partyName]);
      }
    }
  }
  const after = await get(id);
  const changed = FIELDS.filter((k) => (before[k] ?? null) !== (after[k] ?? null));
  if (changed.length) {
    await audit(req, 'updated', `Edited business partner ${before.partyName}`, after,
      Object.fromEntries(changed.map((k) => [k, before[k] ?? null])), Object.fromEntries(changed.map((k) => [k, after[k] ?? null])));
  }
  return after;
}

export async function deleteParty(req, id) {
  const before = await get(id);
  const [[used]] = await pool.query('SELECT (SELECT COUNT(*) FROM wms_weighments WHERE partner_id = ?) + (SELECT COUNT(*) FROM wms_van_orders WHERE partner_id = ?) AS c', [before.id, before.id]);
  if (Number(used.c) > 0) throw new AppError(`This party is on ${used.c} bill${Number(used.c) === 1 ? '' : 's'}. Mark it Inactive instead of deleting it.`, 409);
  const [[order]] = await pool.query("SELECT so.order_no AS orderNo FROM wms_sale_orders so JOIN wms_parties p ON p.id = so.party_id WHERE p.code = ? AND so.status = 'open' LIMIT 1", [`BP${before.id}`]);
  if (order) throw new AppError(`This party has the open sale order ${order.orderNo}. Delete or bill the order first.`, 409);
  await pool.query('DELETE FROM wms_business_partners WHERE id = ?', [before.id]);
  await audit(req, 'deleted', `Deleted business partner ${before.partyName}`, before, snapshot(before), null);
}
