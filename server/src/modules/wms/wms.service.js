/**
 * WMS module - weighbridge (weighment) entry. Owned by the WMS developer.
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import * as v from '../../utils/validate.js';
import { BALE_MATERIALS } from './stock.service.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

export const BRIDGES = ['Weighment One', 'Weighment Two'];
export const LOCATION_TYPES = ['Godown', 'Van', 'Inter Godown', 'Outside'];
export const TRANSACTION_TYPES = ['Purchase', 'Sales'];

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Bill-number prefix of each location (same codes as the old system). */
export const LOCATION_CODES = { 1: 'CH', 2: 'MV', 3: 'KD', 4: 'PD', 5: 'CO', 6: 'HA', 7: 'TJ', 8: 'DA', 9: 'WG', 10: 'BH', 11: 'HY' };
const DEFAULT_LOCATION = 10;

/** The location a bill belongs to: a signed-in godown person works at their own location; admin / head / supervisor may choose one. */
async function resolveLocation(input, req) {
  let id = req.user?.role === 'godown' ? req.user.locationId : Number(input.locationId) || req.user?.locationId || DEFAULT_LOCATION;
  if (!LOCATION_CODES[id]) throw new AppError('Choose a valid location.', 400);
  return id;
}

/** Financial year code, e.g. 2627 for Apr 2026 - Mar 2027. */
function financialYear(date = new Date()) {
  const y = date.getFullYear();
  const start = date.getMonth() >= 3 ? y : y - 1;
  return `${String(start).slice(2)}${String(start + 1).slice(2)}`;
}

export async function getOptions() {
  const [parties] = await pool.query(
    'SELECT id, code, name, kind FROM wms_parties WHERE is_active = 1 ORDER BY name'
  );
  const [materials] = await pool.query(
    'SELECT id, name, material_type AS materialType FROM wms_materials WHERE is_active = 1 ORDER BY name'
  );
  const [supervisors] = await pool.query(
    `SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.is_active = 1 AND r.code IN ('supervisor','head','admin') ORDER BY u.name`
  );
  return { parties, materials, supervisors, bridges: BRIDGES, locationTypes: LOCATION_TYPES };
}

/**
 * There is no scale hardware connected yet, so this returns a simulated reading.
 * Replace the body with the real indicator read (serial port / TCP) when the device is available.
 */
export function readWeighbridge(bridge, below = 0) {
  if (!BRIDGES.includes(bridge)) throw new AppError('Select a weighbridge first.', 400);
  const weight = below > 0 ? Math.round(below * (0.25 + Math.random() * 0.35)) : Math.round(3000 + Math.random() * 12000);
  return { bridge, weight, simulated: true };
}

export async function listWeighments({ q = '', kind = '' } = {}) {
  const like = `%${q}%`;
  const [rows] = await pool.query(
    `SELECT id, bill_no AS billNo, vehicle_number AS vehicleNumber, transaction_type AS transactionType,
            party_name AS partyName, direction, gross_weight AS grossWeight, tare_weight AS tareWeight,
            material_weight AS materialWeight, status, created_at AS createdAt
       FROM wms_weighments
      WHERE (? = '' OR bill_no LIKE ? OR vehicle_number LIKE ? OR party_name LIKE ?)
        AND (? = '' OR entry_kind = ?)
      ORDER BY id DESC LIMIT 500`,
    [q, like, like, like, kind, kind]
  );
  return rows;
}

export async function getWeighment(id) {
  const [[w]] = await pool.query(
    `SELECT id, bill_no AS billNo, vehicle_number AS vehicleNumber, transaction_type AS transactionType,
            location_type AS locationType, party_id AS partyId, partner_id AS partnerId, party_name AS partyName, direction,
            supervisor_name AS supervisorName, weighbridge, gross_weight AS grossWeight,
            tare_weight AS tareWeight, material_weight AS materialWeight, remarks,
            eway_bill_no AS ewayBillNo, dispatched_at AS dispatchedAt, sale_order_id AS saleOrderId, entry_kind AS entryKind,
            status, confirmed_at AS confirmedAt, created_at AS createdAt
       FROM wms_weighments WHERE id = ?`,
    [id]
  );
  if (!w) throw new AppError('Weighment not found.', 404);
  const [items] = await pool.query(
    `SELECT id, material_id AS materialId, material_type AS materialType, material_name AS materialName,
            weighbridge, gross_weight AS grossWeight, material_weight AS materialWeight,
            rate, rate_adjust AS rateAdjust, final_rate AS finalRate, moisture
       FROM wms_weighment_items WHERE weighment_id = ? ORDER BY id`,
    [id]
  );
  return { ...w, items };
}

export async function createWeighment(rawInput, req) {
  let input = rawInput;
  let saleOrder = null;
  if (input.saleOrderId) {
    const [[so]] = await pool.query('SELECT id, order_no, party_id, status FROM wms_sale_orders WHERE id = ?', [input.saleOrderId]);
    if (!so) throw new AppError('Sale order not found.', 400);
    if (so.status !== 'open') throw new AppError('This sale order is closed.', 400);
    saleOrder = so;
    input = { ...input, transactionType: 'Sales', locationType: input.locationType || 'Outside', partyId: so.party_id };
  }
  if (!saleOrder && input.entryKind === 'net') input = { ...input, transactionType: 'Purchase' };
  const vehicle = v.str(input.vehicleNumber, 20, 'Vehicle number', { required: true, pattern: /^[A-Za-z0-9][A-Za-z0-9 \-]*$/, patternMessage: 'Vehicle number may have letters, digits, space and - only.' }).toUpperCase();
  if (!TRANSACTION_TYPES.includes(input.transactionType)) throw new AppError('Select the transaction type.', 400);
  if (!LOCATION_TYPES.includes(input.locationType)) throw new AppError('Select the type.', 400);
  if (!BRIDGES.includes(input.weighbridge)) throw new AppError('Select the weighbridge.', 400);
  const remarks = v.str(input.remarks, 500, 'Remarks');
  const eway = v.str(input.ewayBillNo, 30, 'Eway bill number', { pattern: /^[A-Za-z0-9 \-/]+$/, patternMessage: 'Eway bill number may have letters, digits, space, - and / only.' });
  const locationId = await resolveLocation(input, req);

  let supervisorName = null;
  if (input.supervisorName) {
    const name = v.str(input.supervisorName, 120, 'Supervisor');
    const [[sup]] = await pool.query(
      `SELECT u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.is_active = 1 AND r.code IN ('supervisor','head','admin') AND u.name = ? LIMIT 1`, [name]);
    if (!sup) throw new AppError('Choose the supervisor from the list.', 400);
    supervisorName = sup.name;
  }

  const net = !saleOrder && input.entryKind === 'net';
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) throw new AppError('Add at least one material.', 400);
  if (items.length > 100) throw new AppError('Too many materials on one bill (most 100).', 400);

  let gross = 0;
  let tare = 0;
  let materialWeight;
  if (net) {
    // Net entry: the weight is taken directly, there is no gross / tare pair.
    for (const it of items) v.number(it.materialWeight, 'Material weight', { min: 0.01, max: 1_000_000 });
    materialWeight = items.reduce((sum, it) => sum + num(it.materialWeight), 0);
    if (materialWeight <= 0) throw new AppError('Material weight is required. Get the weight first.', 400);
    if (materialWeight > 1_000_000) throw new AppError('Material weight is too large.', 400);
  } else {
    gross = v.number(input.grossWeight, 'Gross weight', { min: 0, max: 1_000_000 });
    tare = v.number(input.tareWeight, 'Tare weight', { min: 0, max: 1_000_000 });
    if (gross <= 0) throw new AppError('Gross weight is required. Get the loaded weight first.', 400);
    if (tare <= 0) throw new AppError('Tare weight is required. Get the empty weight first.', 400);
    if (tare >= gross) throw new AppError('Tare weight must be less than the gross weight.', 400);
    materialWeight = gross - tare;
    for (const it of items) {
      const w = it.materialWeight === undefined || it.materialWeight === null || it.materialWeight === '' ? materialWeight : v.number(it.materialWeight, 'Material weight', { min: 0.01, max: 1_000_000 });
      if (w > materialWeight + 0.01) throw new AppError('A material weight cannot be more than gross minus tare.', 400);
    }
  }
  // every material must be one of the masters (by name)
  const names = [...new Set(items.map((it) => v.str(it.materialName, 150, 'Material name')).filter(Boolean))];
  if (items.some((it) => !String(it.materialName || '').trim())) throw new AppError('Choose a material for every line.', 400);
  const [known] = await pool.query('SELECT name FROM wms_materials WHERE name IN (?) UNION SELECT name FROM wms_items WHERE name IN (?)', [names, names]);
  const knownSet = new Set(known.map((r) => String(r.name).toLowerCase()));
  const unknown = names.find((nm) => !knownSet.has(nm.toLowerCase()));
  if (unknown) throw new AppError(`Material "${unknown}" is not in the material list.`, 400);

  const direction = input.transactionType === 'Purchase' ? 'IN' : 'OUT';

  let party = null;
  let partnerId = null;
  if (input.partnerId) {
    // customer / vendor picked from the Business Partner master
    const wanted = input.transactionType === 'Purchase' ? 'Vendor' : 'Customer';
    const [[bp]] = await pool.query('SELECT id, party_name AS name, party_type AS type, status FROM wms_business_partners WHERE id = ?', [input.partnerId]);
    if (!bp) throw new AppError('Selected customer / vendor was not found.', 400);
    if (bp.type !== wanted) throw new AppError(`Select a ${wanted.toLowerCase()} for a ${input.transactionType.toLowerCase()}.`, 400);
    if (bp.status !== 'Active') throw new AppError('That party is inactive.', 400);
    party = { id: null, name: bp.name };
    partnerId = bp.id;
  } else if (input.partyId) {
    const [[p]] = await pool.query('SELECT id, name FROM wms_parties WHERE id = ?', [input.partyId]);
    if (!p) throw new AppError('Selected customer / vendor was not found.', 400);
    party = p;
  }

  if (input.transactionType === 'Sales' && !party) throw new AppError('Select the customer for a sales bill.', 400);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // <location code>/<GP for purchases, DC for deliveries>/<financial year>/<running number>; continues after the old system's numbers
    const prefix = `${LOCATION_CODES[locationId]}/${input.transactionType === 'Sales' ? 'DC' : 'GP'}/${financialYear()}/`;
    const [[last]] = await conn.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(bill_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_weighments WHERE bill_no LIKE ? FOR UPDATE", [`${prefix}%`]);
    const [[old]] = await conn.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(bill_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_trans_bills WHERE bill_no LIKE ?", [`${prefix}%`]);
    const billNo = `${prefix}${String(Math.max(Number(last.mx), Number(old.mx)) + 1).padStart(5, '0')}`;
    const [result] = await conn.query(
      `INSERT INTO wms_weighments
         (bill_no, vehicle_number, transaction_type, location_type, party_id, partner_id, party_name, sale_order_id, entry_kind, direction, supervisor_name,
          weighbridge, gross_weight, tare_weight, material_weight, remarks, eway_bill_no, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        billNo, vehicle, input.transactionType, input.locationType, party?.id ?? null, partnerId, party?.name ?? null, saleOrder?.id ?? null, saleOrder ? 'sale' : net ? 'net' : 'gross', direction,
        supervisorName, input.weighbridge, gross, tare, materialWeight,
        remarks || null,
        eway || null, req.user.dbId ?? null,
      ]
    );
    const id = result.insertId;

    for (const it of items) {
      const rate = num(it.rate);
      const adjust = num(it.rateAdjust);
      await conn.query(
        `INSERT INTO wms_weighment_items
           (weighment_id, material_id, material_type, material_name, weighbridge, gross_weight,
            material_weight, rate, rate_adjust, final_rate, moisture)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, it.materialId || null, it.materialType || null, String(it.materialName || '').slice(0, 150) || 'Material',
          input.weighbridge, gross, num(it.materialWeight) || materialWeight, rate, adjust, rate + adjust, num(it.moisture),
        ]
      );
    }

    // Stock follows the bill: a purchase brings the material in, a sale takes it out (bales count as bale stock).
    // A purchase brought in by van is skipped: its stock arrives when the van sheet is submitted, so adding it here would count it twice.
    if (!(input.transactionType === 'Purchase' && input.locationType === 'Van')) {
      const sign = input.transactionType === 'Purchase' ? 1 : -1;
      for (const it of items) {
        const name = String(it.materialName).trim();
        const [[item]] = await conn.query('SELECT id FROM wms_items WHERE name = ? LIMIT 1', [name]);
        const isBale = BALE_MATERIALS.includes(name);
        const kg = Math.round((num(it.materialWeight) || materialWeight) * 100) / 100;
        const bales = isBale ? Math.max(0, Math.min(1_000_000, Math.trunc(num(it.bales)))) : 0;
        await conn.query(
          `INSERT INTO wms_stock_entries (entry_date, location_id, kind, item_id, item_name, bale_count, weight, source, note)
           VALUES (DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), ?, ?, ?, ?, ?, ?, 'weighment', ?)`,
          [locationId, isBale ? 'bale' : 'loose', item?.id ?? null, name.slice(0, 120), sign * bales, sign * kg, `w:${id}`]
        );
      }
    }

    await recordAudit({
      req, conn, module: 'wms', action: 'weighment_created',
      summary: `Weighment ${billNo} finished for vehicle ${vehicle} (${input.transactionType}, net ${materialWeight} kg)`,
      recordType: 'wms_weighments', recordId: id, recordLabel: billNo,
    });
    await conn.commit();
    return getWeighment(id);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** F3: record the Eway bill number and dispatch time of a finished weighment. */
export async function updateDispatch(id, { ewayBillNo, dispatchedAt }, req) {
  const eway = v.str(ewayBillNo, 30, 'Eway bill number', { required: true, pattern: /^[A-Za-z0-9 \-/]+$/, patternMessage: 'Eway bill number may have letters, digits, space, - and / only.' });
  const when = dispatchedAt ? new Date(dispatchedAt) : new Date();
  if (Number.isNaN(when.getTime())) throw new AppError('Dispatch date is not valid.', 400);
  const before = await getWeighment(id);
  await pool.query('UPDATE wms_weighments SET eway_bill_no = ?, dispatched_at = ? WHERE id = ?', [eway, when, id]);
  await recordAudit({
    req, module: 'wms', action: 'weighment_dispatched',
    summary: `Eway bill ${eway} recorded for ${before.billNo}`,
    recordType: 'wms_weighments', recordId: id, recordLabel: before.billNo,
    oldValues: { ewayBillNo: before.ewayBillNo }, newValues: { ewayBillNo: eway },
  });
  return getWeighment(id);
}

/** Open sale orders with their item lists, for the "Sales Order To Sales" screen. */
export async function listSaleOrders() {
  const [orders] = await pool.query(
    `SELECT so.id, so.order_no AS orderNo, so.order_date AS orderDate, so.party_id AS partyId, p.name AS customerName
       FROM wms_sale_orders so JOIN wms_parties p ON p.id = so.party_id
      WHERE so.status = 'open' ORDER BY so.order_date DESC, so.id DESC`
  );
  if (orders.length === 0) return [];
  const [items] = await pool.query(
    `SELECT sale_order_id AS saleOrderId, material_id AS materialId, item_name AS itemName, qty
       FROM wms_sale_order_items WHERE sale_order_id IN (?) ORDER BY id`,
    [orders.map((o) => o.id)]
  );
  return orders.map((o) => ({ ...o, items: items.filter((i) => i.saleOrderId === o.id) }));
}

/** "Confirm" button: locks a finished bill. */
export async function confirmWeighment(id, req) {
  const w = await getWeighment(id);
  if (w.status === 'confirmed') throw new AppError('This bill is already confirmed.', 400);
  await pool.query("UPDATE wms_weighments SET status = 'confirmed', confirmed_at = NOW() WHERE id = ?", [id]);
  await recordAudit({
    req, module: 'wms', action: 'weighment_confirmed', summary: `Bill ${w.billNo} confirmed`,
    recordType: 'wms_weighments', recordId: id, recordLabel: w.billNo,
  });
  return getWeighment(id);
}

/** Delete column in the search list: only bills that are not confirmed yet. */
export async function deleteWeighment(id, req) {
  const w = await getWeighment(id);
  if (w.status === 'confirmed') throw new AppError('A confirmed bill cannot be deleted.', 400);
  // the stock the bill moved goes back
  await pool.query("DELETE FROM wms_stock_entries WHERE source = 'weighment' AND note = ?", [`w:${id}`]);
  await pool.query('DELETE FROM wms_weighments WHERE id = ?', [id]);
  await recordAudit({
    req, module: 'wms', action: 'weighment_deleted', summary: `Bill ${w.billNo} (vehicle ${w.vehicleNumber}) deleted`,
    recordType: 'wms_weighments', recordId: id, recordLabel: w.billNo,
    oldValues: { billNo: w.billNo, vehicleNumber: w.vehicleNumber, materialWeight: w.materialWeight },
  });
  return { id };
}

/** Type-ahead for the weighment party box: active vendors (purchase) or customers (sales) from the Business Partner master. */
export async function searchPartners({ kind = 'customer', q = '' } = {}) {
  const type = kind === 'vendor' ? 'Vendor' : 'Customer';
  const like = `%${String(q).trim()}%`;
  const [rows] = await pool.query(
    `SELECT id, party_name AS name FROM wms_business_partners
      WHERE party_type = ? AND status = 'Active' AND party_name LIKE ? ORDER BY party_name LIMIT 40`,
    [type, like]
  );
  return rows;
}
