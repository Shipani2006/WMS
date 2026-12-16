/** WMS Trans > Reports: PartyWise Purchase Report, Delete Bale and Activity Log Report. */
import ExcelJS from 'exceljs';
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;
const CODE = '^[0-9]+S[0-9]+ '; // a vendor code such as 1S100

function range(q, where, args, column) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push(`${column} BETWEEN ? AND ?`); args.push(from, to);
}
const num = (rows, keys) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = Number(o[k]); return o; });

// ---------------- PartyWise Purchase ----------------
export async function partywise(q) {
  const where = []; const args = [];
  range(q, where, args, 'p.purchase_date');
  const loc = Number(q.locationId) || 0; if (loc) { where.push('p.location_id = ?'); args.push(loc); }
  if (q.vendorFilter === 'with') where.push(`p.vendor_name REGEXP '${CODE}'`);
  if (q.vendorFilter === 'without') where.push(`p.vendor_name NOT REGEXP '${CODE}'`);
  const vendor = text(q.vendor, 80); if (vendor) { where.push('p.vendor_name LIKE ?'); args.push(like(vendor)); }
  const group = text(q.group, 80); if (group) { where.push('p.material_group = ?'); args.push(group); }
  const material = text(q.material, 120); if (material) { where.push('p.material_name = ?'); args.push(material); }
  const [rows] = await pool.query(
    `SELECT MIN(p.id) AS id, l.name AS location, p.vendor_name AS vendorName, p.material_group AS materialGroup, p.material_name AS materialName,
            SUM(p.quantity) AS quantity, SUM(p.moisture) AS moisture, SUM(p.quantity + p.moisture) AS total
       FROM wms_trans_partywise p JOIN wms_locations l ON l.id = p.location_id WHERE ${where.join(' AND ')}
      GROUP BY l.name, p.vendor_name, p.material_group, p.material_name ORDER BY l.name, p.vendor_name, p.material_group, p.material_name LIMIT ${MAX_ROWS}`, args);
  return { items: num(rows, ['quantity', 'moisture', 'total']) };
}
export async function partywiseFilters() {
  const [g] = await pool.query("SELECT DISTINCT material_group AS name FROM wms_trans_partywise WHERE material_group <> '' ORDER BY material_group");
  const [m] = await pool.query('SELECT DISTINCT material_name AS name FROM wms_trans_partywise ORDER BY material_name');
  return { groups: g.map((r) => r.name), materials: m.map((r) => r.name) };
}
export async function partywiseWorkbook(q) {
  const { items } = await partywise(q);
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
  const loc = Number(q.locationId) || 0; if (!loc) throw new AppError('Check the highlighted fields.', 400, { errors: { locationId: 'Choose a branch' } });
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
  const [[b]] = await pool.query("SELECT id, bale_no AS baleNo, weight, material_name AS materialName, location_id AS locationId FROM wms_trans_bales WHERE id = ? AND status <> 'Billed'", [Number(id)]);
  if (!b) throw new AppError('Bale not found, or it is already billed.', 404);
  await pool.query('DELETE FROM wms_trans_bales WHERE id = ?', [b.id]);
  await recordAudit({ req, module: 'wms-trans', action: 'deleted', summary: `Deleted bale ${b.baleNo} (${b.materialName}, ${b.weight} kg)`, recordType: 'wms_trans_bales', recordId: b.id, recordLabel: `Bale ${b.baleNo}`, oldValues: b, newValues: null });
}

// ---------------- Activity Log ----------------
export async function activityLog(q) {
  const where = []; const args = [];
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push('a.logged_at >= ? AND a.logged_at < DATE_ADD(?, INTERVAL 1 DAY)'); args.push(from, to);
  const loc = Number(q.locationId) || 0; if (loc) { where.push('a.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('a.bill_no LIKE ?'); args.push(like(billNo)); }
  const [rows] = await pool.query(
    `SELECT a.id, a.bill_no AS billNo, l.name AS locationName, a.transaction_type AS transactionType, a.material_type AS materialType, a.material_name AS materialName,
            a.material_weight AS materialWeight, a.user_name AS userName, DATE_FORMAT(a.logged_at, '%d-%m-%Y %h:%i %p') AS loggedAt
       FROM wms_trans_activity a JOIN wms_locations l ON l.id = a.location_id WHERE ${where.join(' AND ')} ORDER BY a.logged_at, a.id LIMIT ${MAX_ROWS}`, args);
  return { items: num(rows, ['materialWeight']) };
}
