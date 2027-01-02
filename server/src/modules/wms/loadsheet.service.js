/** WMS - Load Sheet (lorry freight, advance and balance per invoice). Owned by the WMS developer. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import * as v from '../../utils/validate.js';
import { withKeyLock } from '../../utils/keyedLock.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const txt = (v, max) => { const s = String(v ?? '').trim().slice(0, max); return s || null; };
const dateOrNull = (x) => (v.isRealDate(String(x || '')) ? x : null);

const COLS = `id, inv_no AS invNo, DATE_FORMAT(load_date,'%Y-%m-%d') AS loadDate, lorry_no AS lorryNo,
  transport_name AS transportName, mill_name AS millName, material_name AS materialName,
  total_tonage AS totalTonage, deduction, per_ton AS perTon, round_off AS roundOff, total_amount AS totalAmount,
  load_charge AS loadCharge, lorry_adv AS lorryAdv, second_weighment AS secondWeighment,
  adv_payable AS advPayable, lorry_bal AS lorryBal, DATE_FORMAT(bal_pay_date,'%Y-%m-%d') AS balPayDate,
  adv_bal AS advBal, lorry_bal_paid AS lorryBalPaid, account_name AS accountName, account_number AS accountNumber,
  ifsc_code AS ifscCode, veh_no AS vehNo, vendor_code AS vendorCode`;

/** ((tonnage - deduction) x per ton) rounded to the nearest 100; the difference is the round off. */
export function calculate(i) {
  const raw = (r2(n(i.totalTonage)) - r2(n(i.deduction))) * n(i.perTon);
  const totalAmount = raw > 0 ? Math.round(raw / 100) * 100 : 0;
  const roundOff = raw > 0 ? Math.round(totalAmount - raw) : 0;
  const lorryAdv = r2(totalAmount - n(i.loadCharge));
  const lorryBal = n(i.lorryBal);
  const advPayable = r2(lorryAdv - lorryBal - n(i.secondWeighment));
  return { totalAmount, roundOff, lorryAdv, advPayable, advBal: lorryBal };
}

export async function listLoadSheets({ from, to, balance = '' } = {}) {
  const where = [];
  const args = [];
  if (from && !dateOrNull(from)) throw new AppError('From date is not valid.', 400);
  if (to && !dateOrNull(to)) throw new AppError('To date is not valid.', 400);
  v.orderedRange(from, to);
  if (dateOrNull(from)) { where.push('load_date >= ?'); args.push(from); }
  if (dateOrNull(to)) { where.push('load_date <= ?'); args.push(to); }
  if (balance === 'pending') where.push('lorry_bal_paid = 0');
  if (balance === 'paid') where.push('lorry_bal_paid = 1');
  const [rows] = await pool.query(
    `SELECT ${COLS} FROM wms_load_sheets ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY load_date DESC, id DESC LIMIT 2000`,
    args
  );
  return rows;
}

export async function getLoadSheet(id) {
  const [[row]] = await pool.query(`SELECT ${COLS} FROM wms_load_sheets WHERE id = ?`, [id]);
  if (!row) throw new AppError('Load sheet not found.', 404);
  return row;
}

async function clean(input, id = 0) {
  const invNo = v.str(input.invNo, 40, 'Invoice number', { required: true, pattern: /^[A-Za-z0-9\/\-_. ]+$/, patternMessage: 'Invoice number may have letters, digits and / - _ . only.' });
  const loadDate = v.date(input.loadDate, 'Load date');
  const lorryNo = v.str(input.lorryNo, 30, 'Lorry number', { required: true, pattern: /^[A-Za-z0-9 \-]+$/, patternMessage: 'Lorry number may have letters, digits, space and - only.' });
  const transportName = v.str(input.transportName, 120, 'Transport name', { required: true });
  const materialName = v.str(input.materialName, 120, 'Material name', { required: true });
  const millName = v.str(input.millName, 120, 'Mill name');
  const totalTonage = v.number(input.totalTonage, 'Total tonnage', { min: 0.001, max: 1000 });
  const deduction = v.number(input.deduction ?? 0, 'Deduction', { min: 0, max: 1000 });
  if (deduction >= totalTonage) throw new AppError('Deduction must be less than the total tonnage.', 400);
  const perTon = v.number(input.perTon ?? 0, 'Per ton', { min: 0, max: 10_000_000 });
  const loadCharge = v.number(input.loadCharge ?? 0, 'Load charge', { min: 0, max: 10_000_000 });
  const secondWeighment = v.number(input.secondWeighment ?? 0, 'Second weighment', { min: 0, max: 10_000_000 });
  const lorryBal = v.number(input.lorryBal ?? 0, 'Lorry balance', { min: 0, max: 100_000_000 });
  const accountNumber = v.str(input.accountNumber, 40, 'Account number', { pattern: /^[0-9]{6,40}$/, patternMessage: 'Account number must be 6 to 40 digits.' });
  const ifscCode = v.str(input.ifscCode, 20, 'IFSC code', { pattern: /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, patternMessage: 'IFSC looks like SBIN0001234.' }).toUpperCase();
  const vehNo = input.vehNo === '' || input.vehNo == null ? null : v.number(input.vehNo, 'Veh no', { min: 0, max: 99999, integer: true });
  const [[dup]] = await pool.query('SELECT id FROM wms_load_sheets WHERE inv_no = ? AND id <> ? LIMIT 1', [invNo, id]);
  if (dup) throw new AppError(`Invoice number ${invNo} already has a load sheet.`, 409);
  const calc = calculate({ totalTonage, deduction, perTon, loadCharge, secondWeighment, lorryBal });
  // rounding to the nearest 100 must not quietly turn a real amount into nothing
  if (calc.totalAmount === 0 && (totalTonage - deduction) * perTon > 0) throw new AppError('The total comes to less than 50 and would be saved as 0. Check the tonnage and the rate per ton.', 400);
  if (calc.lorryAdv < 0) throw new AppError('Load charge cannot be more than the total amount.', 400);
  if (calc.advPayable < 0) throw new AppError('Lorry balance plus second weighment cannot be more than the lorry advance.', 400);
  const balPayDate = v.date(input.balPayDate, 'Balance pay date', { required: false });
  if (balPayDate && balPayDate < loadDate) throw new AppError('Balance pay date cannot be before the load date.', 400);
  return {
    invNo, loadDate, lorryNo, transportName, millName: millName || null, materialName,
    totalTonage, deduction, perTon, loadCharge, secondWeighment,
    lorryBal, balPayDate, lorryBalPaid: input.lorryBalPaid ? 1 : 0,
    accountName: v.str(input.accountName, 120, 'Account name') || null, accountNumber: accountNumber || null, ifscCode: ifscCode || null,
    vehNo, vendorCode: v.str(input.vendorCode, 30, 'Vendor code') || null,
    ...calc,
  };
}

const FIELDS = ['inv_no', 'load_date', 'lorry_no', 'transport_name', 'mill_name', 'material_name', 'total_tonage', 'deduction', 'per_ton',
  'round_off', 'total_amount', 'load_charge', 'lorry_adv', 'second_weighment', 'adv_payable', 'lorry_bal', 'bal_pay_date', 'adv_bal',
  'lorry_bal_paid', 'account_name', 'account_number', 'ifsc_code', 'veh_no', 'vendor_code'];
const values = (d) => [d.invNo, d.loadDate, d.lorryNo, d.transportName, d.millName, d.materialName, d.totalTonage, d.deduction, d.perTon,
  d.roundOff, d.totalAmount, d.loadCharge, d.lorryAdv, d.secondWeighment, d.advPayable, d.lorryBal, d.balPayDate, d.advBal,
  d.lorryBalPaid, d.accountName, d.accountNumber, d.ifscCode, d.vehNo, d.vendorCode];

export async function createLoadSheet(input, req) {
  return withKeyLock(`ls:${String(input?.invNo ?? '').trim().toLowerCase()}`, () => createLoadSheetNow(input, req));
}

async function createLoadSheetNow(input, req) {
  const d = await clean(input);
  const [r] = await pool.query(
    `INSERT INTO wms_load_sheets (${FIELDS.join(',')}, created_by) VALUES (${FIELDS.map(() => '?').join(',')}, ?)`,
    [...values(d), req.user?.dbId ?? null]
  );
  await recordAudit({ req, module: 'wms', action: 'load_sheet_created', summary: `Load sheet ${d.invNo} created`, recordType: 'wms_load_sheets', recordId: r.insertId, recordLabel: d.invNo });
  return getLoadSheet(r.insertId);
}

export async function updateLoadSheet(id, input, req) {
  return withKeyLock(`ls:${String(input?.invNo ?? '').trim().toLowerCase()}`, () => updateLoadSheetNow(id, input, req));
}

async function updateLoadSheetNow(id, input, req) {
  await getLoadSheet(id);
  const d = await clean(input, Number(id));
  await pool.query(`UPDATE wms_load_sheets SET ${FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`, [...values(d), id]);
  await recordAudit({ req, module: 'wms', action: 'load_sheet_updated', summary: `Load sheet ${d.invNo} updated`, recordType: 'wms_load_sheets', recordId: id, recordLabel: d.invNo });
  return getLoadSheet(id);
}

export async function deleteLoadSheet(id, req) {
  const row = await getLoadSheet(id);
  await pool.query('DELETE FROM wms_load_sheets WHERE id = ?', [id]);
  await recordAudit({ req, module: 'wms', action: 'load_sheet_deleted', summary: `Load sheet ${row.invNo} deleted`, recordType: 'wms_load_sheets', recordId: id, recordLabel: row.invNo });
  return { id };
}
