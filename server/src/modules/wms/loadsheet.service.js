/** WMS - Load Sheet (lorry freight, advance and balance per invoice). Owned by the WMS developer. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const txt = (v, max) => { const s = String(v ?? '').trim().slice(0, max); return s || null; };
const dateOrNull = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);

const COLS = `id, inv_no AS invNo, DATE_FORMAT(load_date,'%Y-%m-%d') AS loadDate, lorry_no AS lorryNo,
  transport_name AS transportName, mill_name AS millName, material_name AS materialName,
  total_tonage AS totalTonage, deduction, per_ton AS perTon, round_off AS roundOff, total_amount AS totalAmount,
  load_charge AS loadCharge, lorry_adv AS lorryAdv, second_weighment AS secondWeighment,
  adv_payable AS advPayable, lorry_bal AS lorryBal, DATE_FORMAT(bal_pay_date,'%Y-%m-%d') AS balPayDate,
  adv_bal AS advBal, lorry_bal_paid AS lorryBalPaid, account_name AS accountName, account_number AS accountNumber,
  ifsc_code AS ifscCode, veh_no AS vehNo, vendor_code AS vendorCode`;

/** ((tonnage - deduction) x per ton) rounded to the nearest 100; the difference is the round off. */
export function calculate(i) {
  const raw = (n(i.totalTonage) - n(i.deduction)) * n(i.perTon);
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

function clean(input) {
  const invNo = txt(input.invNo, 40);
  const lorryNo = txt(input.lorryNo, 30);
  const transportName = txt(input.transportName, 120);
  const materialName = txt(input.materialName, 120);
  if (!invNo) throw new AppError('Enter the invoice number.', 400);
  if (!dateOrNull(input.loadDate)) throw new AppError('Select the load date.', 400);
  if (!lorryNo) throw new AppError('Enter the lorry number.', 400);
  if (!transportName) throw new AppError('Enter the transport name.', 400);
  if (!materialName) throw new AppError('Enter the material name.', 400);
  const totalTonage = n(input.totalTonage);
  if (totalTonage <= 0) throw new AppError('Total tonnage must be more than 0.', 400);
  const deduction = n(input.deduction);
  if (deduction < 0 || deduction >= totalTonage) throw new AppError('Deduction must be less than the total tonnage.', 400);
  for (const k of ['perTon', 'loadCharge', 'secondWeighment', 'lorryBal']) {
    if (n(input[k]) < 0) throw new AppError('Amounts cannot be negative.', 400);
  }
  return {
    invNo, loadDate: input.loadDate, lorryNo, transportName, millName: txt(input.millName, 120), materialName,
    totalTonage, deduction, perTon: n(input.perTon), loadCharge: n(input.loadCharge), secondWeighment: n(input.secondWeighment),
    lorryBal: n(input.lorryBal), balPayDate: dateOrNull(input.balPayDate), lorryBalPaid: input.lorryBalPaid ? 1 : 0,
    accountName: txt(input.accountName, 120), accountNumber: txt(input.accountNumber, 40), ifscCode: txt(input.ifscCode, 20),
    vehNo: input.vehNo === '' || input.vehNo == null ? null : Math.trunc(n(input.vehNo)), vendorCode: txt(input.vendorCode, 30),
    ...calculate(input),
  };
}

const FIELDS = ['inv_no', 'load_date', 'lorry_no', 'transport_name', 'mill_name', 'material_name', 'total_tonage', 'deduction', 'per_ton',
  'round_off', 'total_amount', 'load_charge', 'lorry_adv', 'second_weighment', 'adv_payable', 'lorry_bal', 'bal_pay_date', 'adv_bal',
  'lorry_bal_paid', 'account_name', 'account_number', 'ifsc_code', 'veh_no', 'vendor_code'];
const values = (d) => [d.invNo, d.loadDate, d.lorryNo, d.transportName, d.millName, d.materialName, d.totalTonage, d.deduction, d.perTon,
  d.roundOff, d.totalAmount, d.loadCharge, d.lorryAdv, d.secondWeighment, d.advPayable, d.lorryBal, d.balPayDate, d.advBal,
  d.lorryBalPaid, d.accountName, d.accountNumber, d.ifscCode, d.vehNo, d.vendorCode];

export async function createLoadSheet(input, req) {
  const d = clean(input);
  const [r] = await pool.query(
    `INSERT INTO wms_load_sheets (${FIELDS.join(',')}, created_by) VALUES (${FIELDS.map(() => '?').join(',')}, ?)`,
    [...values(d), req.user?.id ?? null]
  );
  await recordAudit({ req, module: 'wms', action: 'load_sheet_created', summary: `Load sheet ${d.invNo} created`, recordType: 'wms_load_sheets', recordId: r.insertId, recordLabel: d.invNo });
  return getLoadSheet(r.insertId);
}

export async function updateLoadSheet(id, input, req) {
  await getLoadSheet(id);
  const d = clean(input);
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
