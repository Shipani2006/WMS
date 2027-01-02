/** WMS Trans > Reports: PartyWise Purchase Report, Delete Bale and Activity Log Report. */
import ExcelJS from 'exceljs';
import { pool } from '../../config/db.js';
import { isRealDate, optId } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { LOCATION_BY_PREFIX } from './bill-report.service.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => isRealDate(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;

/**
 * PartyWise Purchase rows: the imported ones (wms_trans_partywise) plus the purchases saved live on the WMS side
 * (wms_weighments + wms_weighment_items). A WMS bill already present in wms_trans_bills is skipped (it was imported).
 */
const ALL_PARTYWISE = `(
  SELECT id, purchase_date, location_id, vendor_name, material_group, material_name, quantity, moisture FROM wms_trans_partywise
  UNION ALL
  SELECT i.id + 1000000000, DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30')), ${LOCATION_BY_PREFIX}, COALESCE(w.party_name, ''),
         COALESCE((SELECT g.name FROM wms_items it JOIN wms_group_items gi ON gi.item_id = it.id JOIN wms_groups g ON g.id = gi.group_id
                    WHERE it.name = i.material_name LIMIT 1), ''),
         -- moisture is in kg, as in the old rows (quantity + moisture = material weight)
         i.material_name, ROUND(i.material_weight - i.moisture, 2), i.moisture
    FROM wms_weighment_items i JOIN wms_weighments w ON w.id = i.weighment_id
   WHERE w.transaction_type = 'Purchase' AND w.bill_no IS NOT NULL AND w.bill_no NOT IN (SELECT bill_no FROM wms_trans_bills)
) p`;

/**
 * Activity Log rows: the imported ones plus what the WMS side did on each bill (Load, Empty, one Transaction per material, Finish),
 * taken from wms_weighments / wms_weighment_items. Shown as of the bill's save time, by the supervisor on the bill.
 */
const ALL_ACTIVITY = `(
  SELECT id, location_id, bill_no, transaction_type, material_type, material_name, material_weight, user_name, logged_at FROM wms_trans_activity
  UNION ALL
  SELECT w.id * 10 + 1 + 1000000000, ${LOCATION_BY_PREFIX}, w.bill_no, w.transaction_type, 'Load', '', w.gross_weight, COALESCE(NULLIF(w.supervisor_name, ''), (SELECT u.name FROM users u WHERE u.id = w.created_by), ''), CONVERT_TZ(w.created_at, '+00:00', '+05:30') FROM wms_weighments w WHERE w.bill_no IS NOT NULL
  UNION ALL
  SELECT w.id * 10 + 2 + 1000000000, ${LOCATION_BY_PREFIX}, w.bill_no, w.transaction_type, 'Empty', '', w.tare_weight, COALESCE(NULLIF(w.supervisor_name, ''), (SELECT u.name FROM users u WHERE u.id = w.created_by), ''), CONVERT_TZ(w.created_at, '+00:00', '+05:30') FROM wms_weighments w WHERE w.bill_no IS NOT NULL
  UNION ALL
  SELECT i.id * 10 + 3 + 2000000000, ${LOCATION_BY_PREFIX}, w.bill_no, w.transaction_type, 'Transaction', i.material_name, i.material_weight, COALESCE(NULLIF(w.supervisor_name, ''), (SELECT u.name FROM users u WHERE u.id = w.created_by), ''), CONVERT_TZ(w.created_at, '+00:00', '+05:30')
    FROM wms_weighment_items i JOIN wms_weighments w ON w.id = i.weighment_id WHERE w.bill_no IS NOT NULL
  UNION ALL
  SELECT w.id * 10 + 4 + 1000000000, ${LOCATION_BY_PREFIX}, w.bill_no, w.transaction_type, 'Finish', '', w.material_weight, COALESCE(NULLIF(w.supervisor_name, ''), (SELECT u.name FROM users u WHERE u.id = w.created_by), ''), CONVERT_TZ(w.created_at, '+00:00', '+05:30') FROM wms_weighments w WHERE w.bill_no IS NOT NULL
) a`;

const CODE = '^[0-9]+S[0-9]+ '; // a vendor code such as 1S100

function range(q, where, args, column) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push(`${column} BETWEEN ? AND ?`); args.push(from, to);
}
const num = (rows, keys) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = Number(o[k]); return o; });

/** At most MAX_ROWS rows; `truncated` says that more matched, so the screen can ask for fewer dates. */
const capped = (rows, keys) => ({ items: num(rows.slice(0, MAX_ROWS), keys), truncated: rows.length > MAX_ROWS });

// ---------------- the Vendor box of PartyWise Purchase and Activity (Material Rate) ----------------
/** Vendor names to tick: the business partners, plus any vendor that is only on a bill. */
export async function reportVendors() {
  const [rows] = await pool.query(
    `SELECT name FROM (
       SELECT party_name AS name FROM wms_business_partners WHERE party_type = 'Vendor'
       UNION SELECT vendor_name FROM wms_trans_partywise
       UNION SELECT party_name FROM wms_weighments WHERE transaction_type = 'Purchase'
     ) v WHERE name IS NOT NULL AND name <> '' ORDER BY name`);
  return rows.map((r) => r.name);
}

// ---------------- PartyWise Purchase ----------------
export async function partywise(q) {
  const where = []; const args = [];
  range(q, where, args, 'p.purchase_date');
  const loc = optId(q.locationId); if (loc) { where.push('p.location_id = ?'); args.push(loc); }
  if (q.vendorFilter === 'with') where.push(`p.vendor_name REGEXP '${CODE}'`);
  if (q.vendorFilter === 'without') where.push(`p.vendor_name NOT REGEXP '${CODE}'`);
  const vendor = text(q.vendor, 80); if (vendor) { where.push('p.vendor_name LIKE ?'); args.push(like(vendor)); }
  const vendors = list(q.vendors, 500); if (vendors.length) { where.push('p.vendor_name IN (?)'); args.push(vendors); }
  const group = text(q.group, 80); if (group) { where.push('p.material_group = ?'); args.push(group); }
  const material = text(q.material, 120); if (material) { where.push('p.material_name = ?'); args.push(material); }
  const [rows] = await pool.query(
    `SELECT MIN(p.id) AS id, l.name AS location, p.vendor_name AS vendorName, p.material_group AS materialGroup, p.material_name AS materialName,
            SUM(p.quantity) AS quantity, SUM(p.moisture) AS moisture, SUM(p.quantity + p.moisture) AS total
       FROM ${ALL_PARTYWISE} JOIN wms_locations l ON l.id = p.location_id WHERE ${where.join(' AND ')}
      GROUP BY l.name, p.vendor_name, p.material_group, p.material_name ORDER BY l.name, p.vendor_name, p.material_group, p.material_name LIMIT ${MAX_ROWS + 1}`, args);
  return capped(rows, ['quantity', 'moisture', 'total']);
}
export async function partywiseFilters() {
  const [g] = await pool.query(`SELECT DISTINCT material_group AS name FROM ${ALL_PARTYWISE} WHERE material_group <> '' ORDER BY material_group`);
  const [m] = await pool.query(`SELECT DISTINCT material_name AS name FROM ${ALL_PARTYWISE} ORDER BY material_name`);
  return { groups: g.map((r) => r.name), materials: m.map((r) => r.name) };
}
export async function partywiseWorkbook(q) {
  const { items, truncated } = await partywise(q);
  if (truncated) throw new AppError('Too many rows. Choose fewer dates or one location.', 400);
  if (!items.length) throw new AppError('No records found.', 404);
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('PartyWise Purchase');
  ws.columns = [{ header: 'Location', key: 'location', width: 22 }, { header: 'Vendor Name', key: 'vendorName', width: 40 }, { header: 'Material Group', key: 'materialGroup', width: 22 },
    { header: 'Material Name', key: 'materialName', width: 32 }, { header: 'Quantity', key: 'quantity', width: 12 }, { header: 'Moisture', key: 'moisture', width: 12 }, { header: 'Total(Q+M)', key: 'total', width: 13 }];
  ws.getRow(1).font = { bold: true };
  items.forEach((r) => ws.addRow(r));
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), name: 'PopReport.xlsx' };
}

// ---------------- Delete Bale: bales in stock (not billed yet) ----------------
export async function stockBales(q) {
  const where = ["b.status <> 'Billed'"]; const args = [];
  range(q, where, args, 'b.scanned_date');
  const loc = optId(q.locationId); if (!loc) throw new AppError('Check the highlighted fields.', 400, { errors: { locationId: 'Choose a branch' } });
  where.push('b.location_id = ?'); args.push(loc);
  const material = text(q.material, 120); if (material) { where.push('b.material_name = ?'); args.push(material); }
  const [rows] = await pool.query(
    `SELECT b.id, b.bale_no AS baleNo, b.qr_date AS baleDate, b.weight, b.material_name AS materialName, l.name AS location
       FROM wms_trans_bales b JOIN wms_locations l ON l.id = b.location_id WHERE ${where.join(' AND ')} ORDER BY b.scanned_date, b.bale_no LIMIT ${MAX_ROWS}`, args);
  return { items: num(rows, ['weight']) };
}
export async function stockBaleMaterials() {
  const [m] = await pool.query("SELECT DISTINCT material_name AS name FROM wms_trans_bales WHERE status <> 'Billed' ORDER BY material_name");
  return m.map((r) => r.name);
}
export async function deleteBale(req, id) {
  // a bale is only deleted with a written reason, which is kept in the audit log (the old screen asked for none)
  const reason = text(req.body?.reason, 300);
  if (reason.length < 5) throw new AppError('Enter the reason for deleting the bale (at least 5 characters).', 400);
  const [[b]] = await pool.query("SELECT id, bale_no AS baleNo, weight, material_name AS materialName, location_id AS locationId FROM wms_trans_bales WHERE id = ? AND status <> 'Billed'", [Number(id)]);
  if (!b) throw new AppError('Bale not found, or it is already billed.', 404);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [gone] = await conn.query("DELETE FROM wms_trans_bales WHERE id = ? AND status <> 'Billed'", [b.id]);
    // the bale is counted in the stock figures, so it is taken out of them too
    if (gone.affectedRows) {
      await conn.query(
        `INSERT INTO wms_stock_entries (entry_date, location_id, kind, item_name, bale_count, weight, source, note)
         VALUES (DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), ?, 'bale', ?, -1, ?, 'bale-delete', ?)`,
        [b.locationId, b.materialName, -Number(b.weight), `b:${b.id}`]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  await recordAudit({ req, module: 'wms-trans', action: 'deleted', summary: `Deleted bale ${b.baleNo} (${b.materialName}, ${b.weight} kg). Reason: ${reason}`, recordType: 'wms_trans_bales', recordId: b.id, recordLabel: `Bale ${b.baleNo}`, oldValues: b, newValues: { reason } });
}

// ---------------- Activity Log ----------------
export async function activityLog(q) {
  const where = []; const args = [];
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push('a.logged_at >= ? AND a.logged_at < DATE_ADD(?, INTERVAL 1 DAY)'); args.push(from, to);
  const loc = optId(q.locationId); if (loc) { where.push('a.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('a.bill_no LIKE ?'); args.push(like(billNo)); }
  const [rows] = await pool.query(
    `SELECT a.id, a.bill_no AS billNo, l.name AS locationName, a.transaction_type AS transactionType, a.material_type AS materialType, a.material_name AS materialName,
            a.material_weight AS materialWeight, a.user_name AS userName, DATE_FORMAT(a.logged_at, '%d-%m-%Y %h:%i %p') AS loggedAt, DATE_FORMAT(a.logged_at, '%Y%m%d%H%i') AS sortAt
       FROM ${ALL_ACTIVITY} JOIN wms_locations l ON l.id = a.location_id WHERE ${where.join(' AND ')} ORDER BY a.logged_at, a.bill_no, FIELD(a.material_type, 'Load', 'Empty', 'Transaction', 'Sub-Item', 'Finish'), a.id LIMIT ${MAX_ROWS + 1}`, args);
  return capped(rows, ['materialWeight']);
}

// ---------------- Activity Report (Material Rate): the rate of each material on a bill, and whether it was adjusted ----------------
const RATE_CHANGED = '(i.rate_adjust > 0 AND i.rate_adjust <> i.rate)';
const list = (v, n) => text(v, 4000).split('|').map((x) => x.trim()).filter(Boolean).slice(0, n);

export async function rateActivity(q) {
  const where = ['w.bill_no IS NOT NULL']; const args = [];
  range(q, where, args, "DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30'))");
  const locations = list(q.locationIds, 50).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (locations.length) { where.push(`${LOCATION_BY_PREFIX} IN (?)`); args.push(locations); }
  if (q.vendorFilter === 'with') where.push(`w.party_name REGEXP '${CODE}'`);
  if (q.vendorFilter === 'without') where.push(`COALESCE(w.party_name, '') NOT REGEXP '${CODE}'`);
  const vendor = text(q.vendor, 80); if (vendor) { where.push('w.party_name LIKE ?'); args.push(like(vendor)); }
  const vendors = list(q.vendors, 500); if (vendors.length) { where.push('w.party_name IN (?)'); args.push(vendors); }
  const materials = list(q.materials, 500); if (materials.length) { where.push('i.material_name IN (?)'); args.push(materials); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('w.bill_no LIKE ?'); args.push(like(billNo)); }
  if (q.rateFilter === 'changed') where.push(RATE_CHANGED);
  if (q.rateFilter === 'unchanged') where.push(`NOT ${RATE_CHANGED}`);
  const [rows] = await pool.query(
    `SELECT i.id, w.bill_no AS billNo, DATE_FORMAT(CONVERT_TZ(w.created_at, '+00:00', '+05:30'), '%d-%m-%Y %h:%i %p') AS billedAt,
            DATE_FORMAT(CONVERT_TZ(w.created_at, '+00:00', '+05:30'), '%Y%m%d%H%i') AS sortAt, l.name AS locationName,
            w.transaction_type AS transactionType, COALESCE(w.party_name, '') AS vendorName, i.material_name AS materialName,
            i.material_weight AS materialWeight, i.rate, i.rate_adjust AS rateAdjust, i.final_rate AS finalRate, IF(${RATE_CHANGED}, 'Changed', 'Unchanged') AS rateStatus,
            COALESCE(NULLIF(w.supervisor_name, ''), (SELECT u.name FROM users u WHERE u.id = w.created_by), '') AS userName
       FROM wms_weighment_items i JOIN wms_weighments w ON w.id = i.weighment_id JOIN wms_locations l ON l.id = ${LOCATION_BY_PREFIX}
      WHERE ${where.join(' AND ')} ORDER BY w.created_at, w.bill_no, i.id LIMIT ${MAX_ROWS + 1}`, args);
  return capped(rows, ['materialWeight', 'rate', 'rateAdjust', 'finalRate']);
}
export async function rateActivityMaterials() {
  const [m] = await pool.query("SELECT DISTINCT material_name AS name FROM wms_weighment_items WHERE material_name <> '' ORDER BY material_name");
  return m.map((r) => r.name);
}
