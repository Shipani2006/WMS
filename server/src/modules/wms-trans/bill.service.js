/**
 * WMS Trans > Masters > Update Bill Status / Update Bill No.
 * The bills are the weighments the WMS side writes (table wms_weighments). These two pages only change
 *   - status: a 'confirmed' bill goes back to 'finished' (Revoke), and
 *   - bill_no: the bill number.
 * They never touch weights, rates or anything else on the bill.
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

export async function searchBills(q) {
  const where = []; const args = [];
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (from) { if (!isDate(from)) throw new AppError('From date is not valid.', 400); where.push('DATE(w.created_at) >= ?'); args.push(from); }
  if (to) { if (!isDate(to)) throw new AppError('To date is not valid.', 400); where.push('DATE(w.created_at) <= ?'); args.push(to); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('w.bill_no LIKE ?'); args.push(like(billNo)); }
  const vehicleNo = text(q.vehicleNo, 20); if (vehicleNo) { where.push('w.vehicle_number LIKE ?'); args.push(like(vehicleNo)); }
  const status = text(q.status, 10); if (['finished', 'confirmed'].includes(status)) { where.push('w.status = ?'); args.push(status); }
  const [rows] = await pool.query(
    `SELECT w.id, w.bill_no AS billNo, w.vehicle_number AS vehicleNo, w.transaction_type AS transactionType, w.party_name AS partyName,
            w.status, DATE_FORMAT(w.created_at, '%Y-%m-%d') AS billDate
       FROM wms_weighments w ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY w.created_at DESC, w.id DESC LIMIT 1000`,
    args
  );
  return rows;
}

async function get(id) {
  const [[row]] = await pool.query('SELECT id, bill_no AS billNo, status FROM wms_weighments WHERE id = ?', [Number(id)]);
  if (!row) throw new AppError('Bill not found.', 404);
  return row;
}

/** Revoke: 'confirmed' bills go back to 'finished'. Others are left as they are and counted as skipped. */
export async function revokeBills(req, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Boolean))].slice(0, 500);
  if (!list.length) throw new AppError('Select at least one bill.', 400);
  const [rows] = await pool.query('SELECT id, bill_no AS billNo, status FROM wms_weighments WHERE id IN (?)', [list]);
  const confirmed = rows.filter((r) => r.status === 'confirmed');
  if (confirmed.length) {
    await pool.query("UPDATE wms_weighments SET status = 'finished', confirmed_at = NULL WHERE id IN (?) AND status = 'confirmed'", [confirmed.map((r) => r.id)]);
    for (const b of confirmed) {
      await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Revoked bill ${b.billNo} (confirmed -> finished)`, recordType: 'wms_weighments', recordId: b.id, recordLabel: b.billNo, oldValues: { status: 'confirmed' }, newValues: { status: 'finished' } });
    }
  }
  return { revoked: confirmed.length, skipped: list.length - confirmed.length };
}

export async function updateBillNo(req, id, body) {
  const before = await get(id);
  const billNo = text(body.billNo, 40);
  if (!billNo) throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: 'Bill no is required' } });
  if (!/^[A-Za-z0-9/_.\- ]+$/.test(billNo)) throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: 'Use letters, digits, / - _ . only' } });
  if (billNo === before.billNo) return before;
  try {
    await pool.query('UPDATE wms_weighments SET bill_no = ? WHERE id = ?', [billNo, before.id]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Check the highlighted fields.', 409, { errors: { billNo: 'This bill no is already used' } });
    throw e;
  }
  await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Changed bill no ${before.billNo} to ${billNo}`, recordType: 'wms_weighments', recordId: before.id, recordLabel: billNo, oldValues: { billNo: before.billNo }, newValues: { billNo } });
  return { ...before, billNo };
}
