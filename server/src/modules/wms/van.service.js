/** WMS Trans > Van: purchase orders, van sheets and reports. Owned by the WMS developer. */
import * as v from '../../utils/validate.js';
const { isRealDate } = v;
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { assertCanRemove, withStockLock } from './stock-guard.js';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;
// Text is refused (never silently cut) when it is too long or holds < or >.
const txt = (value, max) => {
  const s = String(value ?? '').trim();
  if (s.length > max) throw new AppError(`A text is too long (most ${max} characters).`, 400);
  if (/[<>]/.test(s)) throw new AppError('Text cannot contain < or >.', 400);
  return s || null;
};
const isDate = (v) => isRealDate(v);
/** A date filter that was typed but is not a real date is refused (400) instead of being ignored. */
const checkDate = (v, label) => { if (v !== undefined && v !== null && v !== '' && !isDate(v)) throw new AppError(`${label} is not a valid date.`, 400); };

export const MATERIAL_TYPES = ['Box Items', 'Mill Items', 'Metal Scraps'];
const LOCATION_CODES = {
  'cheemasandra-bangalore': 'CH', madhavaram: 'MV', kundrathur: 'KD', puducherry: 'PD', coimbatore: 'CO', 'harlur-bangalore': 'HA',
  thanjavur: 'TJ', 'dasanapura-bangalore': 'DA', 'wagholi- pune': 'WA', 'bhosari- pune': 'BH', hyderabad: 'HY',
};
const codeFor = (name) => LOCATION_CODES[String(name).trim().toLowerCase()] || String(name).replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();

function financialYear(d = v.istNow()) {
  // India time, whatever the server's own time zone is
  const y = d.getUTCFullYear();
  const s = d.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(s).slice(2)}${String(s + 1).slice(2)}`;
}

export async function getOptions() {
  const [locations] = await pool.query('SELECT id, name FROM wms_locations ORDER BY id');
  const [vendors] = await pool.query("SELECT id, party_name AS name FROM wms_business_partners WHERE party_type = 'Vendor' AND status = 'Active' ORDER BY party_name");
  const [vans] = await pool.query('SELECT vehicle_number AS vehicleNumber FROM wms_vans WHERE is_active = 1 ORDER BY vehicle_number');
  const [items] = await pool.query('SELECT id, name FROM wms_items ORDER BY name');
  return { locations, vendors, vans: vans.map((v) => v.vehicleNumber), items, materialTypes: MATERIAL_TYPES };
}

const partyLabel = "COALESCE(bp.party_name, NULLIF(TRIM(CONCAT(COALESCE(p.code, ''), ' ', COALESCE(p.name, ''))), ''), o.vendor_name)";

/* ------------------------------------------------------------------ Orders */
const ORDER_SELECT = `SELECT o.id, o.po_no AS poNo, DATE_FORMAT(o.created_at,'%Y-%m-%d') AS createdDate, o.location_id AS locationId, l.name AS godownName,
  o.vehicle_number AS vehicleNumber, o.driver_name AS driverName, o.telecaller_name AS telecallerName, o.loadman_count AS loadmanCount,
  o.loadman_names AS loadmanNames, o.partner_id AS vendorId, ${partyLabel} AS vendorName, o.material_types AS materialTypes,
  o.estimated_qty AS estimatedQty, o.vendor_location AS vendorLocation, o.kilometer_approx AS kilometerApprox, o.status
  FROM wms_van_orders o JOIN wms_locations l ON l.id = o.location_id LEFT JOIN wms_parties p ON p.id = o.vendor_id LEFT JOIN wms_business_partners bp ON bp.id = o.partner_id`;

export async function listOrders({ from, to, locationId } = {}) {
  checkDate(from, 'From date'); checkDate(to, 'To date'); v.orderedRange(from, to);
  const where = [];
  const args = [];
  if (isDate(from)) { where.push("DATE(CONVERT_TZ(o.created_at, '+00:00', '+05:30')) >= ?"); args.push(from); }
  if (isDate(to)) { where.push("DATE(CONVERT_TZ(o.created_at, '+00:00', '+05:30')) <= ?"); args.push(to); }
  if (n(locationId) > 0) { where.push('o.location_id = ?'); args.push(n(locationId)); }
  const [rows] = await pool.query(`${ORDER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.created_at DESC, o.id DESC LIMIT 2000`, args);
  return rows;
}

export async function getOrder(id) {
  const [[row]] = await pool.query(`${ORDER_SELECT} WHERE o.id = ?`, [id]);
  if (!row) throw new AppError('Van purchase order not found.', 404);
  return row;
}

/** A box left empty on the screen arrives as '' and counts as 0. */
const zero = (x) => (x === '' || x === null || x === undefined ? 0 : x);

async function cleanOrder(input, keptVendorId = 0) {
  const locationId = n(input.locationId);
  const vendorId = n(input.vendorId);
  const vehicle = txt(input.vehicleNumber, 40);
  if (vehicle && !/^[A-Za-z0-9][A-Za-z0-9 \-]*$/.test(vehicle)) throw new AppError('Vehicle number may have letters, digits, space and - only.', 400);
  if (!locationId) throw new AppError('Select the godown.', 400);
  if (!vehicle) throw new AppError('Select or enter the vehicle number.', 400);
  if (!vendorId) throw new AppError('Select the vendor.', 400);
  const [[loc]] = await pool.query('SELECT id, name FROM wms_locations WHERE id = ?', [locationId]);
  if (!loc) throw new AppError('Unknown godown.', 400);
  const [[ven]] = await pool.query("SELECT id, status FROM wms_business_partners WHERE id = ? AND party_type = 'Vendor'", [vendorId]);
  if (!ven) throw new AppError('Unknown vendor.', 400);
  if (ven.status !== 'Active' && vendorId !== keptVendorId) throw new AppError('This vendor is inactive. Choose another.', 400);
  const types = (Array.isArray(input.materialTypes) ? input.materialTypes : String(input.materialTypes || '').split(','))
    .map((t) => String(t).trim()).filter((t) => MATERIAL_TYPES.includes(t));
  const estimatedQty = v.number(zero(input.estimatedQty), 'Estimated quantity', { min: 0, max: 1_000_000 });
  return {
    loc, locationId, vendorId, vehicle, driverName: txt(input.driverName, 80), telecallerName: txt(input.telecallerName, 80),
    loadmanCount: v.number(zero(input.loadmanCount), 'Loadman count', { min: 0, max: 1000, integer: true }), loadmanNames: txt(input.loadmanNames, 200),
    materialTypes: types.join(',') || null, estimatedQty, vendorLocation: txt(input.vendorLocation, 120), kilometerApprox: txt(input.kilometerApprox, 30),
  };
}

async function namedLock(conn, name) {
  // one at a time for the same series / stock; a range lock on the table deadlocked when two people saved together
  const [[g]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [name]);
  if (!Number(g.ok)) throw new AppError('The system is busy. Try again.', 503);
}

export async function createOrder(input, req) {
  const d = await cleanOrder(input);
  const conn = await pool.getConnection();
  let lockKey = null;
  try {
    const prefix = `${codeFor(d.loc.name)}/VPO/${financialYear()}/`;
    lockKey = `vpo:${prefix}`; await namedLock(conn, lockKey);
    await conn.beginTransaction();
    const [[m]] = await conn.query('SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(po_no, \'/\', -1) AS UNSIGNED)), 0) AS mx FROM wms_van_orders WHERE po_no LIKE ?', [`${prefix}%`]);
    const poNo = `${prefix}${String(Number(m.mx) + 1).padStart(4, '0')}`;
    const [r] = await conn.query(
      `INSERT INTO wms_van_orders (po_no, location_id, vehicle_number, driver_name, telecaller_name, loadman_count, loadman_names, partner_id, material_types, estimated_qty, vendor_location, kilometer_approx, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [poNo, d.locationId, d.vehicle, d.driverName, d.telecallerName, d.loadmanCount, d.loadmanNames, d.vendorId, d.materialTypes, d.estimatedQty, d.vendorLocation, d.kilometerApprox, req.user?.dbId ?? null]
    );
    await recordAudit({ req, conn, module: 'wms', action: 'van_order_created', summary: `Van purchase order ${poNo} created`, recordType: 'wms_van_orders', recordId: r.insertId, recordLabel: poNo });
    await conn.commit();
    return getOrder(r.insertId);
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    if (lockKey) await conn.query('SELECT RELEASE_LOCK(?)', [lockKey]).catch(() => {});
    conn.release();
  }
}

export async function updateOrder(id, input, req) {
  const cur = await getOrder(id);
  if (cur.status !== 'open') throw new AppError('A closed order cannot be edited. Revoke its van sheet first.', 409);
  const d = await cleanOrder(input, Number(cur.partnerId ?? cur.vendorId) || 0);
  const [done] = await pool.query(
    `UPDATE wms_van_orders SET location_id=?, vehicle_number=?, driver_name=?, telecaller_name=?, loadman_count=?, loadman_names=?, partner_id=?, vendor_id=NULL, material_types=?, estimated_qty=?, vendor_location=?, kilometer_approx=? WHERE id=? AND status='open'`,
    [d.locationId, d.vehicle, d.driverName, d.telecallerName, d.loadmanCount, d.loadmanNames, d.vendorId, d.materialTypes, d.estimatedQty, d.vendorLocation, d.kilometerApprox, id]
  );
  if (!done.affectedRows) throw new AppError('This order was just billed. Refresh the page.', 409);
  await recordAudit({ req, module: 'wms', action: 'van_order_updated', summary: `Van purchase order ${cur.poNo} updated`, recordType: 'wms_van_orders', recordId: id, recordLabel: cur.poNo });
  return getOrder(id);
}

export async function deleteOrder(id, req) {
  const cur = await getOrder(id);
  if (cur.status !== 'open') throw new AppError('A closed order cannot be deleted. Revoke its van sheet first.', 409);
  const [gone] = await pool.query("DELETE FROM wms_van_orders WHERE id = ? AND status = 'open'", [id]);
  if (!gone.affectedRows) throw new AppError('This order was just billed. Refresh the page.', 409);
  await recordAudit({ req, module: 'wms', action: 'van_order_deleted', summary: `Van purchase order ${cur.poNo} deleted`, recordType: 'wms_van_orders', recordId: id, recordLabel: cur.poNo });
  return { id };
}

/** "Proceed Billing": creates the van sheet for an open order and closes the order. */
export async function proceedBilling(id, req) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[o]] = await conn.query('SELECT id, po_no, status, telecaller_name, loadman_count, estimated_qty, vendor_location FROM wms_van_orders WHERE id = ? FOR UPDATE', [id]);
    if (!o) throw new AppError('Van purchase order not found.', 404);
    if (o.status !== 'open') throw new AppError('This order is already billed.', 409);
    const [r] = await conn.query(
      `INSERT INTO wms_van_sheets (order_id, sheet_date, loadman_count, telecaller_name, estimated_qty_order, vendor_location, created_by)
       VALUES (?, DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), ?, ?, ?, ?, ?)`,
      [id, o.loadman_count, o.telecaller_name, o.estimated_qty, o.vendor_location, req.user?.dbId ?? null]
    );
    await conn.query("UPDATE wms_van_orders SET status = 'closed' WHERE id = ?", [id]);
    await recordAudit({ req, conn, module: 'wms', action: 'van_billing_started', summary: `Van purchase order ${o.po_no} sent to billing`, recordType: 'wms_van_orders', recordId: id, recordLabel: o.po_no });
    await conn.commit();
    return { sheetId: r.insertId };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

/* ------------------------------------------------------------------ Sheets */
const EXPENSE_KEYS = ['diesel', 'driverSalary', 'loadmanWages', 'loadmanBata', 'driverBata', 'food', 'weighment', 'otherExpenses', 'maintenance'];
// Van Purchase Incentives is not a cost: the old system adds it to the profit.

/** Money maths of a van sheet; the same numbers the old system shows. */
export function computeTotals(sheet, items) {
  const lines = items.map((it) => {
    const costVan = r2(n(it.vanRate) * n(it.acceptedQty));
    const costGodown = r2(n(it.godownRate) * n(it.acceptedQty));
    return { ...it, costVan, costGodown, profit: r2(costGodown - costVan) };
  });
  const sum = (k) => r2(lines.reduce((s, l) => s + n(l[k]), 0));
  const totalValue = sum('costVan');
  const costGodown = sum('costGodown');
  const expenses = r2(EXPENSE_KEYS.reduce((s, k) => s + n(sheet[k]), 0));
  const purchaseRate = r2(totalValue + expenses);
  const finalTotal = r2(totalValue - n(sheet.deduction));
  return {
    lines,
    totals: {
      partyQty: sum('partyQty'), godownQty: sum('godownQty'), acceptedQty: sum('acceptedQty'),
      totalValue, costGodown, expenses, purchaseRate, gpRate: costGodown, profit: r2(costGodown - purchaseRate + n(sheet.incentives)),
      finalTotal, finalPaid: r2(finalTotal + n(sheet.gstAmount)), kilometer: r2(Math.max(0, n(sheet.odometerEnd) - n(sheet.odometerStart))),
    },
  };
}

const SHEET_SELECT = `SELECT s.id, s.order_id AS orderId, o.po_no AS poNo, DATE_FORMAT(s.sheet_date,'%Y-%m-%d') AS sheetDate, o.location_id AS locationId, l.name AS godownName,
  o.vehicle_number AS vehicleNumber, o.driver_name AS driverName, o.partner_id AS vendorId, ${partyLabel} AS vendorName,
  s.odometer_start AS odometerStart, s.odometer_end AS odometerEnd, s.loadman_count AS loadmanCount, s.telecaller_name AS telecallerName,
  s.gst_type AS gstType, s.estimated_qty_order AS estimatedQtyOrder, s.grading_supervisor AS gradingSupervisor, s.gst_no AS gstNo,
  s.vendor_location AS vendorLocation, s.diesel, s.driver_salary AS driverSalary, s.loadman_wages AS loadmanWages, s.loadman_bata AS loadmanBata,
  s.driver_bata AS driverBata, s.food, s.weighment, s.other_expenses AS otherExpenses, s.incentives, s.maintenance, s.deduction, s.gst_amount AS gstAmount,
  s.remarks, s.vendor_account AS vendorAccount, s.status
  FROM wms_van_sheets s JOIN wms_van_orders o ON o.id = s.order_id JOIN wms_locations l ON l.id = o.location_id LEFT JOIN wms_parties p ON p.id = o.vendor_id LEFT JOIN wms_business_partners bp ON bp.id = o.partner_id`;

const ITEM_SELECT = `SELECT id, item_id AS itemId, item_name AS itemName, godown_rate AS godownRate, van_rate AS vanRate,
  party_qty AS partyQty, godown_qty AS godownQty, accepted_qty AS acceptedQty FROM wms_van_sheet_items WHERE sheet_id = ? ORDER BY id`;

export async function getSheet(id) {
  const [[s]] = await pool.query(`${SHEET_SELECT} WHERE s.id = ?`, [id]);
  if (!s) throw new AppError('Van sheet not found.', 404);
  const [items] = await pool.query(ITEM_SELECT, [id]);
  const { lines, totals } = computeTotals(s, items);
  return { ...s, items: lines, totals };
}

export async function listSheets({ from, to, locationId } = {}) {
  checkDate(from, 'From date'); checkDate(to, 'To date'); v.orderedRange(from, to);
  const where = [];
  const args = [];
  if (isDate(from)) { where.push('s.sheet_date >= ?'); args.push(from); }
  if (isDate(to)) { where.push('s.sheet_date <= ?'); args.push(to); }
  if (n(locationId) > 0) { where.push('o.location_id = ?'); args.push(n(locationId)); }
  const [sheets] = await pool.query(`${SHEET_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY s.sheet_date DESC, s.id DESC LIMIT 2000`, args);
  if (sheets.length === 0) return [];
  const [items] = await pool.query(
    `SELECT sheet_id AS sheetId, item_id AS itemId, item_name AS itemName, godown_rate AS godownRate, van_rate AS vanRate, party_qty AS partyQty, godown_qty AS godownQty, accepted_qty AS acceptedQty
       FROM wms_van_sheet_items WHERE sheet_id IN (?)`, [sheets.map((s) => s.id)]
  );
  return sheets.map((s) => {
    const { totals } = computeTotals(s, items.filter((i) => i.sheetId === s.id));
    return { ...s, kgs: totals.acceptedQty, vanPurchaseValue: totals.purchaseRate, godownCost: totals.costGodown, profit: totals.profit, vanCost: totals.totalValue, expenses: totals.expenses };
  });
}

function cleanSheet(input, submit) {
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length > 200) throw new AppError('Too many material rows.', 400);
  const sheet = {
    sheetDate: input.sheetDate ? v.date(input.sheetDate, 'Sheet date', { yearsBack: 3, daysAhead: 1 }) : null,
    odometerStart: v.number(zero(input.odometerStart), 'Odometer start', { min: 0, max: 9_999_999 }), odometerEnd: v.number(zero(input.odometerEnd), 'Odometer end', { min: 0, max: 9_999_999 }), loadmanCount: v.number(zero(input.loadmanCount), 'Loadman count', { min: 0, max: 1000, integer: true }),
    telecallerName: txt(input.telecallerName, 80), gstType: input.gstType === 'GST' ? 'GST' : 'Without GST', estimatedQtyOrder: v.number(zero(input.estimatedQtyOrder), 'Estimated quantity', { min: 0, max: 1_000_000 }),
    gradingSupervisor: txt(input.gradingSupervisor, 80), gstNo: ((g) => { if (g && !/^[A-Za-z0-9]{15}$/.test(g)) throw new AppError('GST no has 15 letters and digits.', 400); return g ? g.toUpperCase() : null; })(txt(input.gstNo, 30)), vendorLocation: txt(input.vendorLocation, 120),
    deduction: v.number(zero(input.deduction), 'Deduction', { min: 0, max: 100_000_000 }), gstAmount: v.number(zero(input.gstAmount), 'GST amount', { min: 0, max: 100_000_000 }), remarks: txt(input.remarks, 500), vendorAccount: txt(input.vendorAccount, 500),
  };
  for (const k of EXPENSE_KEYS) sheet[k] = v.number(zero(input[k]), k, { min: 0, max: 100_000_000 });
  sheet.incentives = v.number(zero(input.incentives), 'Incentives', { min: 0, max: 100_000_000 }); // income, kept out of the expense total
  if ((submit || sheet.odometerEnd > 0) && sheet.odometerEnd < sheet.odometerStart) throw new AppError('Odometer end reading cannot be less than the start reading.', 400);
  for (const k of [...EXPENSE_KEYS, 'incentives', 'deduction', 'gstAmount']) if (sheet[k] < 0) throw new AppError('Amounts cannot be negative.', 400);
  const rows = items.map((it) => ({
    itemId: n(it.itemId), godownRate: v.number(zero(it.godownRate), 'Godown rate', { min: 0, max: 1_000_000 }), vanRate: v.number(zero(it.vanRate), 'Van rate', { min: 0, max: 1_000_000 }),
    partyQty: v.number(zero(it.partyQty), 'Party quantity', { min: 0, max: 1_000_000 }), godownQty: v.number(zero(it.godownQty), 'Godown quantity', { min: 0, max: 1_000_000 }),
    acceptedQty: v.number(zero(it.acceptedQty), 'Accepted quantity', { min: 0, max: 1_000_000 }),
  }));
  if (new Set(rows.map((r) => r.itemId)).size !== rows.length) throw new AppError('The same material is on the sheet twice. Keep one row per material.', 400);
  // a draft may be saved before the godown has weighed; a submitted sheet may not accept what never arrived
  for (const r of rows) if ((submit || r.godownQty > 0) && r.acceptedQty > r.godownQty + 0.001) throw new AppError('Accepted quantity cannot be more than the quantity received at the godown.', 400);
  for (const r of rows) {
    if (!r.itemId) throw new AppError('Select the material in every row.', 400);
    if ([r.godownRate, r.vanRate, r.partyQty, r.godownQty, r.acceptedQty].some((x) => x < 0)) throw new AppError('Rates and quantities cannot be negative.', 400);
  }
  if (submit) {
    if (!sheet.sheetDate) throw new AppError('Sheet date is required.', 400);
    if (rows.length === 0) throw new AppError('Add at least one material before submitting.', 400);
    if (rows.some((r) => r.acceptedQty <= 0)) throw new AppError('Accepted quantity must be more than 0 in every row.', 400);
  }
  return { sheet, rows };
}

export async function saveSheet(id, input, submit, req) {
  const cur = await getSheet(id);
  if (cur.status === 'submitted') throw new AppError('A submitted van sheet cannot be changed. Revoke it first.', 409);
  const { sheet, rows } = cleanSheet(input, submit);
  const ids = [...new Set(rows.map((r) => r.itemId))];
  let names = new Map();
  if (ids.length) {
    const [found] = await pool.query('SELECT id, name FROM wms_items WHERE id IN (?)', [ids]);
    names = new Map(found.map((f) => [f.id, f.name]));
    if (ids.some((i) => !names.has(i))) throw new AppError('Unknown material in the list.', 400);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[now]] = await conn.query('SELECT status FROM wms_van_sheets WHERE id = ? FOR UPDATE', [id]);
    if (now?.status === 'submitted') throw new AppError('A submitted van sheet cannot be changed. Revoke it first.', 409);
    await conn.query(
      `UPDATE wms_van_sheets SET sheet_date=COALESCE(?, sheet_date), odometer_start=?, odometer_end=?, loadman_count=?, telecaller_name=?, gst_type=?, estimated_qty_order=?,
        grading_supervisor=?, gst_no=?, vendor_location=?, diesel=?, driver_salary=?, loadman_wages=?, loadman_bata=?, driver_bata=?, food=?, weighment=?, other_expenses=?,
        incentives=?, maintenance=?, deduction=?, gst_amount=?, remarks=?, vendor_account=?, status=? WHERE id=?`,
      [sheet.sheetDate, sheet.odometerStart, sheet.odometerEnd, sheet.loadmanCount, sheet.telecallerName, sheet.gstType, sheet.estimatedQtyOrder,
        sheet.gradingSupervisor, sheet.gstNo, sheet.vendorLocation, sheet.diesel, sheet.driverSalary, sheet.loadmanWages, sheet.loadmanBata, sheet.driverBata, sheet.food,
        sheet.weighment, sheet.otherExpenses, sheet.incentives, sheet.maintenance, sheet.deduction, sheet.gstAmount, sheet.remarks, sheet.vendorAccount, submit ? 'submitted' : 'draft', id]
    );
    await conn.query('DELETE FROM wms_van_sheet_items WHERE sheet_id = ?', [id]);
    if (rows.length) {
      await conn.query(
        'INSERT INTO wms_van_sheet_items (sheet_id, item_id, item_name, godown_rate, van_rate, party_qty, godown_qty, accepted_qty) VALUES ?',
        [rows.map((r) => [id, r.itemId, names.get(r.itemId), r.godownRate, r.vanRate, r.partyQty, r.godownQty, r.acceptedQty])]
      );
    }
    await recordAudit({ req, conn, module: 'wms', action: submit ? 'van_sheet_submitted' : 'van_sheet_saved', summary: `Van sheet ${cur.poNo} ${submit ? 'submitted' : 'saved'}`, recordType: 'wms_van_sheets', recordId: id, recordLabel: cur.poNo });
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  return getSheet(id);
}

/** Revoke: removes the van sheet and opens the purchase order again. */
export async function revokeSheet(id, req, { force = false } = {}) {
  const cur = await getSheet(id);
  await withStockLock(cur.locationId, async (conn) => {
    // only a submitted sheet has put material into the stock
    if (!force && cur.status === 'submitted') await assertCanRemove(cur.locationId, cur.items.map((i) => ({ name: i.itemName, weight: i.acceptedQty })), conn);
    try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM wms_van_sheet_items WHERE sheet_id = ?', [id]);
    await conn.query('DELETE FROM wms_van_sheets WHERE id = ?', [id]);
    await conn.query("UPDATE wms_van_orders SET status = 'open' WHERE id = ?", [cur.orderId]);
    await recordAudit({ req, conn, module: 'wms', action: 'van_sheet_revoked', summary: `Van sheet ${cur.poNo} revoked`, recordType: 'wms_van_sheets', recordId: id, recordLabel: cur.poNo });
    await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    }
  });
  return { orderId: cur.orderId };
}

/* ----------------------------------------------------------------- Reports */
export async function detailReport(params) {
  const sheets = await listSheets(params);
  return sheets.filter((s) => s.status === 'submitted').map((s) => ({
    date: s.sheetDate, branch: s.godownName, vendor: s.vendorName, kgs: s.kgs, godownCost: s.godownCost,
    vanCost: s.vanCost, expenses: s.expenses, totalVanCost: s.vanPurchaseValue, profit: s.profit,
  }));
}

export async function monthlyReport(params) {
  const sheets = (await listSheets(params)).filter((s) => s.status === 'submitted');
  const map = new Map();
  for (const s of sheets) {
    const ym = s.sheetDate.slice(0, 7);
    const key = `${ym}|${s.godownName}`;
    const cur = map.get(key) || { ym, branch: s.godownName, kgs: 0, profit: 0 };
    cur.kgs = r2(cur.kgs + s.kgs);
    cur.profit = r2(cur.profit + s.profit);
    map.set(key, cur);
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return [...map.values()]
    .sort((a, b) => (a.ym === b.ym ? a.branch.localeCompare(b.branch) : b.ym.localeCompare(a.ym)))
    .map((r) => ({ month: MONTHS[Number(r.ym.slice(5)) - 1], year: r.ym.slice(0, 4), branch: r.branch, kgs: r.kgs, profit: r.profit }));
}
