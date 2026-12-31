/**
 * WMS Trans > Masters > Update Bill Status / Update Bill No.
 * The bills are the weighments the WMS side writes (table wms_weighments). These two pages only change
 *   - status: a 'confirmed' bill goes back to 'finished' (Revoke), and
 *   - bill_no: the bill number.
 * They never touch weights, rates or anything else on the bill.
 */
import { pool } from '../../config/db.js';
import { isRealDate } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';
import { optId } from '../../utils/validate.js';
import { LOCATION_BY_PREFIX } from './bill-report.service.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => isRealDate(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

const IMPORTED = 2_000_000_000; // ids of bills from the old system (wms_trans_bills) are shown as IMPORTED + id

export async function searchBills(q) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (from && !isDate(from)) throw new AppError('From date is not valid.', 400);
  if (to && !isDate(to)) throw new AppError('To date is not valid.', 400);
  if (from && to && from > to) throw new AppError('From date must not be after To Date.', 400);
  const billNo = text(q.billNo, 40); const vehicleNo = text(q.vehicleNo, 20);
  const status = text(q.status, 10);
  const build = (dateCol, billCol, vehCol) => {
    const where = []; const args = [];
    if (from) { where.push(`${dateCol} >= ?`); args.push(from); }
    if (to) { where.push(`${dateCol} <= ?`); args.push(to); }
    if (billNo) { where.push(`${billCol} LIKE ?`); args.push(like(billNo)); }
    // spaces do not matter: AK53AA6440 finds AK 53 AA 6440
    if (vehicleNo) { where.push(`REPLACE(${vehCol}, ' ', '') LIKE ?`); args.push(like(vehicleNo.replace(/\s+/g, ''))); }
    return { where, args };
  };
  const w = build("DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30'))", 'w.bill_no', 'w.vehicle_number');
  const t = build('t.bill_date', 't.bill_no', 't.vehicle_no');
  const loc = optId(q.locationId); // none = all locations
  if (loc) { w.where.push(`${LOCATION_BY_PREFIX} = ?`); w.args.push(loc); t.where.push('t.location_id = ?'); t.args.push(loc); }
  if (['finished', 'confirmed'].includes(status)) { w.where.push('w.status = ?'); w.args.push(status); }
  // Bills from the old system have no confirm step: they are listed as finished.
  const includeImported = !status || status === 'finished';
  const parts = [
    `SELECT w.id, w.bill_no AS billNo, w.vehicle_number AS vehicleNo, w.transaction_type AS transactionType, w.party_name AS partyName,
            w.status, DATE_FORMAT(CONVERT_TZ(w.created_at, '+00:00', '+05:30'), '%Y-%m-%d') AS billDate, w.created_at AS sortAt, w.in_time AS inTime, w.out_time AS outTime
       FROM wms_weighments w ${w.where.length ? `WHERE ${w.where.join(' AND ')}` : ''}`,
  ];
  let args = [...w.args];
  if (includeImported) {
    parts.push(`SELECT t.id + ${IMPORTED}, t.bill_no, t.vehicle_no, IF(t.p_type LIKE 'Purchase%', 'Purchase', 'Sales'), t.party_name,
            'finished', DATE_FORMAT(t.bill_date, '%Y-%m-%d'), t.bill_date, NULL, NULL
       FROM wms_trans_bills t ${t.where.length ? `WHERE ${t.where.join(' AND ')}` : ''}`);
    args = [...args, ...t.args];
  }
  const [rows] = await pool.query(`SELECT x.id, x.billNo, x.vehicleNo, x.transactionType, x.partyName, x.status, x.billDate, x.inTime, x.outTime FROM (${parts.join(' UNION ALL ')}) x ORDER BY x.sortAt DESC, x.id DESC LIMIT 1000`, args);
  return rows;
}

async function get(id) {
  const n = Number(id);
  if (n >= IMPORTED) {
    const [[row]] = await pool.query("SELECT id, bill_no AS billNo, 'finished' AS status FROM wms_trans_bills WHERE id = ?", [n - IMPORTED]);
    if (!row) throw new AppError('Bill not found.', 404);
    return { ...row, imported: true };
  }
  const [[row]] = await pool.query('SELECT id, bill_no AS billNo, status, in_time AS inTime, out_time AS outTime FROM wms_weighments WHERE id = ?', [n]);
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
    const [posted] = await pool.query("SELECT bill_no AS billNo FROM wms_zoho_postings WHERE weighment_id IN (?) AND status IN ('posted', 'posting')", [confirmed.map((r) => r.id)]);
    if (posted.length) throw new AppError(`Already in Zoho Books, so it cannot be revoked: ${posted.map((p) => p.billNo).join(', ')}. Cancel it in Zoho Books first.`, 409);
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
  if (String(body.billNo).trim().length > 40) throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: 'Bill no is too long (most 40 characters)' } });
  // same shape as every bill: LOCATION/TYPE/FINANCIAL YEAR/NUMBER, e.g. BH/GP/2627/00012
  if (!/^[A-Z]{2}\/[A-Z]{2,4}\/\d{4}\/\d{1,8}$/.test(billNo)) throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: 'Bill no looks like BH/GP/2627/00012' } });
  // Empty In Time / Load Out Time: only bills made here have them; an absent or empty value keeps the old one
  const times = {};
  for (const [key, column] of [['inTime', 'in_time'], ['outTime', 'out_time']]) {
    if (!body[key] || before.imported) continue;
    const at = new Date(body[key]);
    if (Number.isNaN(at.getTime())) throw new AppError('Check the highlighted fields.', 400, { errors: { [key]: 'Enter a valid date and time' } });
    if (!before[key] || Math.abs(at - before[key]) >= 60_000) times[column] = at; // the screen works in whole minutes
  }
  const nextIn = times.in_time ?? before.inTime; const nextOut = times.out_time ?? before.outTime;
  if (Object.keys(times).length && nextIn && nextOut && nextOut < nextIn) throw new AppError('Check the highlighted fields.', 400, { errors: { outTime: 'Load Out Time is before Empty In Time' } });
  const saveTimes = async () => {
    if (!Object.keys(times).length) return;
    await pool.query('UPDATE wms_weighments SET ? WHERE id = ?', [times, before.id]);
    await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Changed the in / out time of bill ${billNo}`, recordType: 'wms_weighments', recordId: before.id, recordLabel: billNo, oldValues: { inTime: before.inTime, outTime: before.outTime }, newValues: times });
  };
  if (billNo === before.billNo) {
    if (Object.keys(times).length && before.status === 'confirmed') throw new AppError('A confirmed bill cannot be changed. Revoke it first.', 409);
    await saveTimes();
    return before;
  }
  if (before.status === 'confirmed') throw new AppError('A confirmed bill cannot be renumbered. Revoke it first.', 409);
  const [, oldType, oldYear] = String(before.billNo).split('/');
  const [, newType, newYear] = billNo.split('/');
  if (oldYear && (newType !== oldType || newYear !== oldYear)) {
    throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: `Keep the type and year: only the number after ${String(before.billNo).split('/').slice(0, 3).join('/')}/ can change` } });
  }
  // the number stays in its own location's series, so a bill cannot move to another location
  if (billNo.split('/')[0] !== String(before.billNo).split('/')[0]) throw new AppError('Check the highlighted fields.', 400, { errors: { billNo: `Bill no must start with ${String(before.billNo).split('/')[0]}/ (this bill's location)` } });
  try {
    const [[clash]] = await pool.query('SELECT 1 AS x FROM wms_weighments WHERE bill_no = ? UNION SELECT 1 FROM wms_trans_bills WHERE bill_no = ? LIMIT 1', [billNo, billNo]);
    if (clash) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    if (before.imported) {
      await pool.query('UPDATE wms_trans_bills SET bill_no = ? WHERE id = ?', [billNo, before.id - IMPORTED]);
      await pool.query('UPDATE wms_trans_activity SET bill_no = ? WHERE bill_no = ?', [billNo, before.billNo]);
    }
    else await pool.query('UPDATE wms_weighments SET bill_no = ? WHERE id = ?', [billNo, before.id]);
    await pool.query('UPDATE wms_trans_bales SET invoice_no = ? WHERE invoice_no = ?', [billNo, before.billNo]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Check the highlighted fields.', 409, { errors: { billNo: 'This bill no is already used' } });
    throw e;
  }
  await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Changed bill no ${before.billNo} to ${billNo}`, recordType: before.imported ? 'wms_trans_bills' : 'wms_weighments', recordId: before.imported ? before.id - IMPORTED : before.id, recordLabel: billNo, oldValues: { billNo: before.billNo }, newValues: { billNo } });
  await saveTimes();
  return { ...before, billNo };
}
