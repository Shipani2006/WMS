/** WMS Trans > Reports: Stock Report, Bale Conversion Report and Bale Transaction Report. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;

function dateRange(q, where, args, column) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push(`${column} BETWEEN ? AND ?`); args.push(from, to);
}
const num = (rows, keys) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = Number(o[k]); return o; });

/** Stock of every material at a location (or all), optionally one material. */
export async function stockReport(q) {
  const where = []; const args = [];
  const loc = Number(q.locationId) || 0; if (loc) { where.push('s.location_id = ?'); args.push(loc); }
  const material = text(q.material, 120); if (material) { where.push('s.material_name = ?'); args.push(material); }
  const [rows] = await pool.query(
    `SELECT s.id, s.material_name AS materialName, s.quantity, l.name AS location, DATE_FORMAT(s.updated_at, '%Y-%m-%d %H:%i') AS asOf
       FROM wms_trans_stock s JOIN wms_locations l ON l.id = s.location_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.name, s.material_name`, args);
  return { items: num(rows, ['quantity']) };
}
export async function stockMaterials() {
  const [rows] = await pool.query('SELECT DISTINCT material_name AS name FROM wms_trans_stock ORDER BY material_name');
  return rows.map((r) => r.name);
}

export async function baleConversions(q) {
  const where = []; const args = [];
  dateRange(q, where, args, 'c.bill_date');
  const loc = Number(q.locationId) || 0; if (loc) { where.push('c.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('c.bill_no LIKE ?'); args.push(like(billNo)); }
  const [rows] = await pool.query(
    `SELECT c.id, c.bill_no AS billNo, DATE_FORMAT(c.bill_date, '%d/%m/%Y') AS billDate, c.from_material AS fromMaterial, c.to_material AS toMaterial,
            c.bale_count AS baleCount, c.weight, c.status, l.name AS location
       FROM wms_trans_bale_conversions c JOIN wms_locations l ON l.id = c.location_id WHERE ${where.join(' AND ')} ORDER BY c.bill_date, c.bill_no LIMIT ${MAX_ROWS}`, args);
  return { items: num(rows, ['weight']) };
}

export async function baleFilters() {
  const [m] = await pool.query('SELECT DISTINCT material_name AS name FROM wms_trans_bales ORDER BY material_name');
  const [s] = await pool.query("SELECT DISTINCT supervisor AS name FROM wms_trans_bales WHERE supervisor <> '' ORDER BY supervisor");
  return { materials: m.map((r) => r.name), supervisors: s.map((r) => r.name) };
}

export async function baleTransactions(q) {
  const where = []; const args = [];
  dateRange(q, where, args, 'b.scanned_date');
  const loc = Number(q.locationId) || 0; if (loc) { where.push('b.location_id = ?'); args.push(loc); }
  const material = text(q.material, 120); if (material) { where.push('b.material_name = ?'); args.push(material); }
  const supervisor = text(q.supervisor, 80); if (supervisor) { where.push('b.supervisor = ?'); args.push(supervisor); }
  const [rows] = await pool.query(
    `SELECT b.id, DATE_FORMAT(b.scanned_date, '%d/%m/%Y') AS scannedDate, l.name AS location, b.supervisor, b.bale_no AS baleNo, b.qr_date AS qrDate, b.weight,
            b.material_name AS materialName, b.status, b.party_name AS partyName, b.invoice_no AS invoiceNo, DATE_FORMAT(b.invoice_date, '%d/%m/%Y') AS invoiceDate
       FROM wms_trans_bales b JOIN wms_locations l ON l.id = b.location_id WHERE ${where.join(' AND ')} ORDER BY b.scanned_date, b.qr_date, b.bale_no LIMIT ${MAX_ROWS}`, args);
  return { items: num(rows, ['weight']) };
}
