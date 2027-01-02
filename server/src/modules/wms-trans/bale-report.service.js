/** WMS Trans > Reports: Stock Report, Bale Conversion Report and Bale Transaction Report. */
import { pool } from '../../config/db.js';
import { isRealDate, optId } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => isRealDate(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;

function dateRange(q, where, args, column) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  where.push(`${column} BETWEEN ? AND ?`); args.push(from, to);
}
const num = (rows, keys) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = Number(o[k]); return o; });

/**
 * Stock of every material, optionally of one location / material.
 * = the imported stock snapshot (wms_trans_stock)
 *   + what the WMS side has changed since: stock entries that are not the 'legacy-opening' load (that load is the snapshot itself,
 *     so counting it again would double the stock) and the accepted quantity of submitted van sheets.
 * Loose items and bales both use the item name as the material name, as in the snapshot.
 */
const ALL_STOCK = `(
  SELECT location_id, material_name, quantity, updated_at AS at FROM wms_trans_stock
  UNION ALL
  SELECT location_id, item_name COLLATE utf8mb4_unicode_ci, weight, created_at FROM wms_stock_entries WHERE source IS NULL OR source <> 'legacy-opening'
  UNION ALL
  SELECT o.location_id, vi.item_name COLLATE utf8mb4_unicode_ci, vi.accepted_qty, s.sheet_date
    FROM wms_van_sheet_items vi
    JOIN wms_van_sheets s ON s.id = vi.sheet_id AND s.status = 'submitted'
    JOIN wms_van_orders o ON o.id = s.order_id
   WHERE vi.item_id IS NOT NULL
) s`;

export async function stockReport(q, db = pool) { // db: a connection the caller already holds, so no second one is needed
  const where = []; const args = [];
  const loc = optId(q.locationId); if (loc) { where.push('s.location_id = ?'); args.push(loc); }
  const material = text(q.material, 120); if (material) { where.push('s.material_name = ?'); args.push(material); }
  const [rows] = await db.query(
    `SELECT s.material_name AS materialName, SUM(s.quantity) AS quantity, l.name AS location, DATE_FORMAT(MAX(s.at), '%Y-%m-%d %H:%i') AS asOf
       FROM ${ALL_STOCK} JOIN wms_locations l ON l.id = s.location_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      GROUP BY l.id, l.name, s.material_name ORDER BY l.name, s.material_name`, args);
  return { items: num(rows, ['quantity']).map((r, i) => ({ id: i + 1, ...r })) };
}
/** Fixed assets and cost heads that the old Stock Report lists in its Material Name filter even though they hold no sellable stock. */
const NON_SELLABLE_MATERIALS = ['BALER MACHINE', 'TRACTOR', 'FORKLIFT', 'LADDER', 'BULL PARTS & ACCESSORIES', 'SQUARE TUBE', 'PAPER CUTTING MACHINE', 'GENERATOR', 'WEIGHMENT STONE',
  'CONCRETE RADIAL LOADER', 'Labour Cost', 'COMPUTER & ACCESSORIES', 'WEIGHBRIDGE', 'CYLINDER', 'ELECTRICAL ITEMS', 'FURNITURES', 'IRON & STEEL', 'KITCHEN EQUIPMENTS',
  'CAMERA & ACCESSORIES', 'BLACK GALAXY(GRANITE)', 'STEEL GRAY(GRANITE)', 'ASHOK LEYLAND BADA DOST I4TNDD', 'BELT CONVEYORS'];
export async function stockMaterials() {
  const [rows] = await pool.query(`SELECT DISTINCT s.material_name AS name FROM ${ALL_STOCK} ORDER BY s.material_name`);
  return [...new Set([...rows.map((r) => r.name), ...NON_SELLABLE_MATERIALS])].sort((a, b) => a.localeCompare(b));
}

export async function baleConversions(q) {
  const where = []; const args = [];
  dateRange(q, where, args, 'c.bill_date');
  const loc = optId(q.locationId); if (loc) { where.push('c.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('c.bill_no LIKE ?'); args.push(like(billNo)); }
  const [rows] = await pool.query(
    `SELECT c.id, c.bill_no AS billNo, DATE_FORMAT(c.bill_date, '%d/%m/%Y') AS billDate, c.from_material AS fromMaterial, c.to_material AS toMaterial,
            c.bale_count AS baleCount, c.weight, c.status, l.name AS location
       FROM wms_trans_bale_conversions c JOIN wms_locations l ON l.id = c.location_id WHERE ${where.join(' AND ')} ORDER BY c.bill_date, c.bill_no LIMIT ${MAX_ROWS + 1}`, args);
  return { items: num(rows.slice(0, MAX_ROWS), ['weight']), truncated: rows.length > MAX_ROWS };
}

export async function baleFilters() {
  const [m] = await pool.query('SELECT DISTINCT material_name AS name FROM wms_trans_bales ORDER BY material_name');
  const [s] = await pool.query("SELECT DISTINCT supervisor AS name FROM wms_trans_bales WHERE supervisor <> '' ORDER BY supervisor");
  return { materials: m.map((r) => r.name), supervisors: s.map((r) => r.name) };
}

export async function baleTransactions(q) {
  const where = []; const args = [];
  dateRange(q, where, args, 'b.scanned_date');
  const loc = optId(q.locationId); if (loc) { where.push('b.location_id = ?'); args.push(loc); }
  const material = text(q.material, 120); if (material) { where.push('b.material_name = ?'); args.push(material); }
  const supervisor = text(q.supervisor, 80); if (supervisor) { where.push('b.supervisor = ?'); args.push(supervisor); }
  const [rows] = await pool.query(
    `SELECT b.id, DATE_FORMAT(b.scanned_date, '%d/%m/%Y') AS scannedDate, l.name AS location, b.supervisor, b.bale_no AS baleNo, b.qr_date AS qrDate, b.weight,
            b.material_name AS materialName, b.status, b.party_name AS partyName, b.invoice_no AS invoiceNo, DATE_FORMAT(b.invoice_date, '%d/%m/%Y') AS invoiceDate
       FROM wms_trans_bales b JOIN wms_locations l ON l.id = b.location_id WHERE ${where.join(' AND ')} ORDER BY b.scanned_date, b.qr_date, b.bale_no LIMIT ${MAX_ROWS + 1}`, args);
  return { items: num(rows.slice(0, MAX_ROWS), ['weight']), truncated: rows.length > MAX_ROWS };
}
