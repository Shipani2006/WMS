/** WMS Trans > Reports: bill-level reports (Summary, Detail, Vehicle Transaction) over wms_trans_bills. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;

/** Bills of a date range, optionally of one location / bill no / vehicle. Dates are required. */
export async function listBills(q) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  const where = ['b.bill_date BETWEEN ? AND ?']; const args = [from, to];
  const loc = Number(q.locationId) || 0; if (loc) { where.push('b.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('b.bill_no LIKE ?'); args.push(like(billNo)); }
  const vehicleNo = text(q.vehicleNo, 30); if (vehicleNo) { where.push("REPLACE(b.vehicle_no,' ','') LIKE ?"); args.push(like(vehicleNo.replace(/\s+/g, ''))); }
  const [rows] = await pool.query(
    `SELECT b.id, b.bill_no AS billNo, DATE_FORMAT(b.bill_date,'%Y-%m-%d') AS billDate, b.p_type AS pType, b.vehicle_no AS vehicleNo, b.party_name AS partyName,
            b.load_weight AS loadWeight, b.empty_weight AS emptyWeight, b.net_weight AS netWeight, b.status, COALESCE(l.name,'') AS location
       FROM wms_trans_bills b LEFT JOIN wms_locations l ON l.id = b.location_id
      WHERE ${where.join(' AND ')} ORDER BY b.bill_date, b.p_type, b.bill_no LIMIT ${MAX_ROWS + 1}`,
    args
  );
  const truncated = rows.length > MAX_ROWS;
  const items = (truncated ? rows.slice(0, MAX_ROWS) : rows).map((r) => ({ ...r, loadWeight: Number(r.loadWeight), emptyWeight: Number(r.emptyWeight), netWeight: Number(r.netWeight) }));
  return { items, truncated };
}
