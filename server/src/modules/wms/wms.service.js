/**
 * WMS module - weighbridge (weighment) entry. Owned by the WMS developer.
 */
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { ROLES } from '../../config/roles.js';
import { assertOwnPhotos, attachToWeighment } from './weighment-photos.service.js';
import { AppError } from '../../utils/AppError.js';
import * as v from '../../utils/validate.js';
import { BALE_MATERIALS, stockOnHand } from './stock.service.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { reconcile } from './reconcile.js';
import { agentGet, pickScale } from './agent-hub.service.js';
import { claimReadings, sourceOfWeights } from './weight-source.service.js';
import { assertCanRemove, withStockLock } from './stock-guard.js';

export const BRIDGES = ['Weighment One', 'Weighment Two'];
export const LOCATION_TYPES = ['Godown', 'Van', 'Inter Godown', 'Outside'];
export const TRANSACTION_TYPES = ['Purchase', 'Sales'];

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const r2 = (x) => Math.round(x * 100) / 100;

/** Bill-number prefix of each location (same codes as the old system). */
export const LOCATION_CODES = { 1: 'CH', 2: 'MV', 3: 'KD', 4: 'PD', 5: 'CO', 6: 'HA', 7: 'TJ', 8: 'DA', 9: 'WG', 10: 'BH', 11: 'HY' };
const DEFAULT_LOCATION = 10;

/** The location a bill belongs to: a signed-in godown person works at their own location; admin / head / supervisor may choose one. */
export async function resolveLocation(input, req) {
  const asked = input.locationId === undefined || input.locationId === null || input.locationId === '' ? 0 : Number(input.locationId);
  if (Number.isNaN(asked)) throw new AppError('Choose a valid location.', 400);
  if (req.user?.role !== 'godown' && asked && !LOCATION_CODES[asked]) throw new AppError('Choose a valid location.', 400);
  const id = req.user?.role === 'godown' ? (req.user.locationId || DEFAULT_LOCATION) : asked || req.user?.locationId || DEFAULT_LOCATION;
  if (!LOCATION_CODES[id]) throw new AppError('Choose a valid location.', 400);
  return id;
}

/** Financial year code, e.g. 2627 for Apr 2026 - Mar 2027. */
function financialYear(date = v.istNow()) {
  // India time, whatever the server's own time zone is
  const y = date.getUTCFullYear();
  const start = date.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(start).slice(2)}${String(start + 1).slice(2)}`;
}

/**
 * The rate already set for a material under WMS Trans > Masters > Material Rate Update.
 * The rate agreed with this partner wins; failing that, the location's Individual Items
 * rate is used; failing that, 0, so the operator can still set one on the Rate Adjust popup.
 */
export async function materialRate({ itemId, transactionType = 'Purchase', partnerId = 0, locationId } = {}, req) {
  const item = Number(itemId);
  if (!item) throw new AppError('Choose a material.', 400);
  const txn = transactionType === 'Sales' ? 'Sales' : 'Purchase';
  const partnerType = txn === 'Sales' ? 'Customer' : 'Vendor';
  const party = Number(partnerId) || 0;
  const loc = await resolveLocation({ locationId }, req);
  const [rows] = await pool.query(
    `SELECT rate FROM wms_material_rates
      WHERE location_id = ? AND transaction_type = ? AND item_id = ?
        AND ((partner_type <> 'Individual Items' AND party_id = ? AND ? > 0) OR (partner_type = 'Individual Items' AND party_id = 0))
      ORDER BY (partner_type = 'Individual Items') ASC, (partner_type = ?) DESC
      LIMIT 1`,
    [loc, txn, item, party, party, partnerType]
  );
  return { rate: rows.length ? Number(rows[0].rate) : 0 };
}

/** The rate a bill line is priced at: the sale order's, else the one in Material Rate Update, else 0. */
async function lineRate(db, { saleOrderId, name, transactionType, partnerId, locationId }) {
  const material = String(name).trim();
  if (saleOrderId) {
    const [[line]] = await db.query('SELECT rate FROM wms_sale_order_items WHERE sale_order_id = ? AND item_name = ? AND rate > 0 LIMIT 1', [saleOrderId, material]);
    if (line) return Number(line.rate);
  }
  const [[rate]] = await db.query(
    `SELECT r.rate FROM wms_material_rates r JOIN wms_items i ON i.id = r.item_id
      WHERE r.location_id = ? AND r.transaction_type = ? AND i.name = ?
        AND ((r.partner_type <> 'Individual Items' AND r.party_id = ? AND ? > 0) OR (r.partner_type = 'Individual Items' AND r.party_id = 0))
      ORDER BY (r.partner_type = 'Individual Items') ASC, (r.partner_type = ?) DESC LIMIT 1`,
    [locationId, transactionType, material, partnerId || 0, partnerId || 0, transactionType === 'Sales' ? 'Customer' : 'Vendor']);
  return rate ? Number(rate.rate) : 0;
}

export async function getOptions() {
  const [parties] = await pool.query(
    'SELECT id, code, name, kind FROM wms_parties WHERE is_active = 1 ORDER BY name'
  );
  // The materials of the WMS Trans Item Master (type = the item's group), plus the WMS materials it does not have.
  // The two tables number their rows separately, so the WMS ones are moved up to keep every id in the list unique.
  const [materials] = await pool.query(
    `SELECT i.id, i.name, COALESCE((SELECT g.name FROM wms_group_items gi JOIN wms_groups g ON g.id = gi.group_id WHERE gi.item_id = i.id LIMIT 1), '') AS materialType
       FROM wms_items i
     UNION ALL
     SELECT m.id + 1000000, m.name, m.material_type FROM wms_materials m
      WHERE m.is_active = 1 AND NOT EXISTS (SELECT 1 FROM wms_items i WHERE i.name = m.name)
     ORDER BY name`
  );
  const [supervisors] = await pool.query(
    `SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.is_active = 1 AND r.code IN ('supervisor','head','admin') ORDER BY u.name`
  );
  // Purchase Net Entry offers only the materials set in WMS Trans > Net Entry Mapping
  const [netMaterials] = await pool.query("SELECT i.id, i.name, 'Net entry' AS materialType FROM wms_net_entry_items n JOIN wms_items i ON i.id = n.item_id ORDER BY i.name");
  // the bales a conversion makes are sold like any material, though neither master lists them
  const listed = new Set(materials.map((m) => m.name));
  BALE_MATERIALS.forEach((name, i) => { if (!listed.has(name)) materials.push({ id: 2000000 + i, name, materialType: 'BALE' }); });
  return { parties, materials, netMaterials, supervisors, bridges: BRIDGES, locationTypes: LOCATION_TYPES };
}

/**
 * One reading from a weighbridge indicator.
 *
 * The indicator is cabled to the PC at the bridge, so this server cannot read it
 * directly. The agent on that PC (tools/weighbridge-agent) holds the live value;
 * agent-hub.service.js picks the agent for this user and weighbridge PC.
 *
 * A registered scale that cannot be read is an error, never a made-up figure.
 * With no scale registered and no agent configured the reading is simulated while
 * WEIGHBRIDGE_ALLOW_SIMULATED permits it, and `simulated: true` says so.
 */
export async function readWeighbridge(bridge, below = 0, above = 0, { user, station = '' } = {}) {
  if (!BRIDGES.includes(bridge)) throw new AppError('Select a weighbridge first.', 400);
  const { registered, target } = await pickScale(user, bridge, station);

  if (target) {
    try {
      const reading = await fetchAgentReading(target, env.weighbridge.timeoutMs);
      return { bridge, station: target.station || '', weight: reading.weight, stable: true, simulated: reading.simulated, at: reading.at || new Date().toISOString() };
    } catch (e) {
      if (registered || !env.weighbridge.allowSimulated) {
        throw new AppError(`The ${bridge} indicator did not answer (${e.message}). Check the weighbridge PC and try again.`, 503);
      }
      console.error(`[weighbridge] ${bridge} agent unreachable: ${e.message}; falling back to a simulated reading.`);
    }
  } else if (!env.weighbridge.allowSimulated) {
    throw new AppError(`No indicator is configured for ${bridge}.`, 503);
  }

  const weight = below > 0 ? Math.round(below * (0.25 + Math.random() * 0.35)) : Math.round(Math.max(above, 0) + 3000 + Math.random() * 12000);
  return { bridge, station: '', weight, stable: true, simulated: true, at: new Date().toISOString() };
}

/** Ask the agent for its latest stable reading. Kept small: one GET, one timeout. */
async function fetchAgentReading(target, timeoutMs) {
  const res = await agentGet(target, '/reading', timeoutMs);
  let body = null;
  try { body = JSON.parse(res.buffer.toString('utf8')); } catch { /* handled below */ }
  if (res.status !== 200) throw new Error(body?.error || `HTTP ${res.status}`);
  const weight = Number(body?.weight);
  if (!Number.isFinite(weight) || weight < 0) throw new Error('the agent sent no usable weight');
  if (body?.stable === false) throw new Error('the scale has not settled yet');
  const simulated = Boolean(body?.simulated);
  if (simulated && !env.weighbridge.allowSimulated) throw new Error('the agent is in demo mode');
  return { weight: Math.round(weight * 100) / 100, simulated, at: body?.at };
}

export async function listWeighments({ q = '', kind = '', locationId = 0 } = {}) {
  const like = `%${String(q).replace(/[\\%_]/g, '\\$&')}%`; // a typed % or _ is just text
  const scope = locationId && LOCATION_CODES[locationId] ? `${LOCATION_CODES[locationId]}/%` : '%';
  const [rows] = await pool.query(
    `SELECT id, bill_no AS billNo, vehicle_number AS vehicleNumber, transaction_type AS transactionType,
            party_name AS partyName, direction, gross_weight AS grossWeight, tare_weight AS tareWeight,
            material_weight AS materialWeight, status, created_at AS createdAt,
            (gross_source = 'simulated' OR tare_source = 'simulated'
              OR EXISTS (SELECT 1 FROM wms_weighment_items i WHERE i.weighment_id = wms_weighments.id AND i.weight_source = 'simulated')) AS isTest
       FROM wms_weighments
      WHERE (? = '' OR bill_no LIKE ? OR REPLACE(vehicle_number, ' ', '') LIKE REPLACE(?, ' ', '') OR party_name LIKE ?)
        AND (? = '' OR entry_kind = ?)
        AND bill_no LIKE ?
      ORDER BY id DESC LIMIT 500`,
    [q, like, like, like, kind, kind, scope]
  );
  return rows;
}

export async function getWeighment(id) {
  const [[w]] = await pool.query(
    `SELECT id, bill_no AS billNo, vehicle_number AS vehicleNumber, transaction_type AS transactionType,
            location_type AS locationType, party_id AS partyId, partner_id AS partnerId, party_name AS partyName, direction,
            supervisor_name AS supervisorName, weighbridge, gross_weight AS grossWeight,
            tare_weight AS tareWeight, material_weight AS materialWeight, remarks,
            gross_source AS grossSource, tare_source AS tareSource,
            eway_bill_no AS ewayBillNo, dispatched_at AS dispatchedAt, sale_order_id AS saleOrderId, entry_kind AS entryKind,
            status, confirmed_at AS confirmedAt, created_at AS createdAt,
            in_time AS inTime, out_time AS outTime, created_by_name AS createdBy,
            (SELECT so.order_no FROM wms_sale_orders so WHERE so.id = wms_weighments.sale_order_id) AS saleOrderNo
       FROM wms_weighments WHERE id = ?`,
    [id]
  );
  if (!w) throw new AppError('Weighment not found.', 404);
  const [items] = await pool.query(
    `SELECT id, material_id AS materialId, material_type AS materialType, material_name AS materialName,
            weighbridge, gross_weight AS grossWeight, material_weight AS materialWeight,
            weight_source AS weightSource, rate, rate_adjust AS rateAdjust, final_rate AS finalRate, moisture, bales
       FROM wms_weighment_items WHERE weighment_id = ? ORDER BY id`,
    [id]
  );
  // the scanned bales billed on this invoice, listed one by one on the printed invoice slip
  const [baleList] = await pool.query(
    'SELECT bale_no AS baleNo, qr_date AS qrDate, material_name AS materialName, weight FROM wms_trans_bales WHERE invoice_no = ? ORDER BY id',
    [w.billNo]
  );
  // gross - tare against the sum of the per-material weights: a difference is flagged, never silently accepted
  const sources = [w.grossSource, w.tareSource, ...items.map((i) => i.weightSource)];
  return { ...w, isTest: sources.includes('simulated'), isTyped: sources.includes('typed'), items, baleList, reconciliation: reconcile(w.materialWeight, items) };
}

/**
 * A bill by its number, for printing. Bills of the old software were imported as
 * header figures only: their materials come from the activity log when it has them,
 * and there are no rates.
 */
export async function billByNumber(billNo) {
  const no = String(billNo || '').trim().slice(0, 40);
  if (!no) throw new AppError('Enter the bill number.', 400);
  const [[live]] = await pool.query('SELECT id FROM wms_weighments WHERE bill_no = ?', [no]);
  if (live) return getWeighment(live.id);
  const [[b]] = await pool.query(
    `SELECT id, bill_no AS billNo, location_id AS locationId, bill_date AS billDate, p_type AS pType, vehicle_no AS vehicleNumber, party_name AS partyName,
            load_weight AS grossWeight, empty_weight AS tareWeight, net_weight AS materialWeight
       FROM wms_trans_bills WHERE bill_no = ?`, [no]);
  if (!b) throw new AppError(`Bill ${no} not found.`, 404);
  const purchase = String(b.pType).startsWith('Purchase');
  const [lines] = await pool.query(
    "SELECT material_name AS materialName, material_weight AS materialWeight FROM wms_trans_activity WHERE bill_no = ? AND material_type = 'Transaction' AND material_name <> '' ORDER BY logged_at, id", [no]);
  const items = (lines.length ? lines : [{ materialName: '', materialWeight: b.materialWeight }])
    .map((l, i) => ({ id: i + 1, materialType: '', weighbridge: '', grossWeight: b.grossWeight, rate: 0, rateAdjust: 0, finalRate: 0, moisture: 0, bales: null, ...l }));
  const [baleList] = await pool.query('SELECT bale_no AS baleNo, qr_date AS qrDate, material_name AS materialName, weight FROM wms_trans_bales WHERE invoice_no = ? ORDER BY id', [no]);
  return {
    ...b, id: null, imported: true, transactionType: purchase ? 'Purchase' : 'Sales', direction: purchase ? 'IN' : 'OUT', status: 'finished',
    createdAt: b.billDate, items, baleList, isTest: false, isTyped: false,
  };
}

/** Each material of a sale order: how much was ordered and how much its bills have delivered. Deleting a bill gives it back. */
async function orderBalance(saleOrderId, conn = pool) {
  const [ordered] = await conn.query('SELECT item_name AS name, qty FROM wms_sale_order_items WHERE sale_order_id = ? ORDER BY id', [saleOrderId]);
  const [sold] = await conn.query(
    `SELECT i.material_name AS name, SUM(i.material_weight) AS kg FROM wms_weighment_items i
       JOIN wms_weighments w ON w.id = i.weighment_id WHERE w.sale_order_id = ? GROUP BY i.material_name`, [saleOrderId]);
  const lines = new Map();
  for (const o of ordered) {
    const k = String(o.name).trim().toLowerCase();
    const line = lines.get(k) || { name: o.name, qty: 0, delivered: 0 };
    line.qty = r2(line.qty + Number(o.qty));
    lines.set(k, line);
  }
  for (const s of sold) {
    const line = lines.get(String(s.name).trim().toLowerCase());
    if (line) line.delivered = r2(Number(s.kg));
  }
  return lines;
}

/** [in, out]: the first and the last time a weight was read. Times that make no sense are left out. */
function weighingTimes(list) {
  const times = (Array.isArray(list) ? list : []).slice(0, 2).map((t) => new Date(typeof t === 'string' ? t : NaN))
    .filter((d) => d.getTime() > Date.now() - 7 * 864e5 && d.getTime() < Date.now() + 36e5).sort((a, b) => a - b);
  return [times[0] ?? null, times.length > 1 ? times[1] : null];
}

export async function createWeighment(rawInput, req) {
  let input = rawInput;
  let saleOrder = null;
  if (input.saleOrderId) {
    const [[so]] = await pool.query('SELECT id, order_no, party_id, status FROM wms_sale_orders WHERE id = ?', [input.saleOrderId]);
    if (!so) throw new AppError('Sale order not found.', 400);
    if (so.status !== 'open') throw new AppError('This sale order is closed.', 400);
    saleOrder = so;
    const [soItems] = await pool.query('SELECT item_name AS name FROM wms_sale_order_items WHERE sale_order_id = ?', [so.id]);
    saleOrder.materials = new Set(soItems.map((r) => String(r.name).toLowerCase()));
    input = { ...input, transactionType: 'Sales', locationType: input.locationType || 'Outside', partyId: so.party_id };
    // an order made for a Business Partner keeps the bill linked to that partner
    const [[pty]] = await pool.query('SELECT code FROM wms_parties WHERE id = ?', [so.party_id]);
    const bp = /^BP(\d+)$/.exec(pty?.code || '');
    input.partnerId = bp ? Number(bp[1]) : undefined;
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
    for (const it of items) it.materialWeight = r2(v.number(it.materialWeight, 'Material weight', { min: 0.01, max: 1_000_000 }));
    materialWeight = r2(items.reduce((sum, it) => sum + it.materialWeight, 0));
    if (materialWeight <= 0) throw new AppError('Material weight is required. Get the weight first.', 400);
    if (materialWeight > 1_000_000) throw new AppError('Material weight is too large.', 400);
  } else {
    // weights are rounded to 2 decimals first so gross - tare = net always holds on the bill
    gross = r2(v.number(input.grossWeight, 'Gross weight', { min: 0, max: 1_000_000 }));
    tare = r2(v.number(input.tareWeight, 'Tare weight', { min: 0, max: 1_000_000 }));
    if (gross <= 0) throw new AppError('Gross weight is required. Get the loaded weight first.', 400);
    if (tare <= 0) throw new AppError('Tare weight is required. Get the empty weight first.', 400);
    if (tare >= gross) throw new AppError('Tare weight must be less than the gross weight.', 400);
    materialWeight = r2(gross - tare);
    if (items.length === 1) {
      const given = items[0].materialWeight;
      if (given !== undefined && given !== null && given !== '') {
        const w = r2(v.number(given, 'Material weight', { min: 0.01, max: 1_000_000 }));
        if (Math.abs(w - materialWeight) > 0.01) throw new AppError(`With one material its weight must equal the net weight (${materialWeight} kg).`, 400);
      }
      items[0].materialWeight = materialWeight; // one material carries the whole net
    } else {
      // several materials share the net: each has its own weight and together they equal the net
      for (const it of items) it.materialWeight = r2(v.number(it.materialWeight, 'Material weight', { min: 0.01, max: 1_000_000 }));
      const sum = r2(items.reduce((a2, it) => a2 + it.materialWeight, 0));
      if (Math.abs(sum - materialWeight) > 0.01) throw new AppError(`The material weights add up to ${sum} kg but the net weight is ${materialWeight} kg. They must match.`, 400);
    }
  }
  for (const it of items) {
    // Moisture / Rust is a weight entered on the Add Moisture/Rust popup, not a
    // percentage; the column is DECIMAL(6,2), so that is the ceiling.
    it.moisture = v.number(it.moisture ?? 0, 'Moisture', { min: 0, max: 9999.99 });
    it.rate = v.number(it.rate ?? 0, 'Rate', { min: 0, max: 10_000_000 });
    // Rate Adjust, when entered, is the rate the bill is priced at (as in the old software), so never negative.
    it.rateAdjust = v.number(it.rateAdjust ?? 0, 'Rate adjust', { min: 0, max: 10_000_000 });
    if (it.moisture > Number(it.materialWeight || 0)) throw new AppError('Moisture / Rust cannot be more than the material weight.', 400);
    if (it.bales !== undefined && it.bales !== null && it.bales !== '') it.bales = v.number(it.bales, 'Bales', { min: 0, max: 1_000_000, integer: true });
    if (BALE_MATERIALS.includes(String(it.materialName || '').trim()) && !(Number(it.bales) > 0)) throw new AppError(`Enter the number of bales for ${String(it.materialName).trim()}.`, 400);
  }
  // every material must be one of the masters (by name)
  const names = [...new Set(items.map((it) => v.str(it.materialName, 150, 'Material name')).filter(Boolean))];
  if (items.some((it) => !String(it.materialName || '').trim())) throw new AppError('Choose a material for every line.', 400);
  const [known] = await pool.query('SELECT name FROM wms_materials WHERE name IN (?) UNION SELECT name FROM wms_items WHERE name IN (?)', [names, names]);
  const knownSet = new Set([...known.map((r) => String(r.name)), ...BALE_MATERIALS].map((x) => x.toLowerCase()));
  const unknown = names.find((nm) => !knownSet.has(nm.toLowerCase()));
  if (unknown) throw new AppError(`Material "${unknown}" is not in the material list.`, 400);
  if (net) {
    // Net Entry only handles the materials set in the Net Entry Mapping master
    const [mapped] = await pool.query('SELECT i.name FROM wms_net_entry_items n JOIN wms_items i ON i.id = n.item_id');
    const ok = new Set(mapped.map((r) => String(r.name).toLowerCase()));
    const bad = names.find((nm) => !ok.has(nm.toLowerCase()));
    if (bad) throw new AppError(`Material "${bad}" is not in the Net Entry Mapping.`, 400);
  }
  if (saleOrder) {
    const off = names.find((nm) => !saleOrder.materials.has(nm.toLowerCase()));
    if (off) throw new AppError(`Material "${off}" is not on sale order ${saleOrder.order_no}.`, 400);
  }

  const direction = input.transactionType === 'Purchase' ? 'IN' : 'OUT';

  let party = null;
  let partnerId = null;
  if (input.partnerId) {
    // any active partner from the Business Partner master, customer or vendor
    const [[bp]] = await pool.query('SELECT id, party_name AS name, status FROM wms_business_partners WHERE id = ?', [input.partnerId]);
    if (!bp) throw new AppError('Selected customer / vendor was not found.', 400);
    if (bp.status !== 'Active') throw new AppError('That party is inactive.', 400);
    party = { id: null, name: bp.name };
    partnerId = bp.id;
  } else if (input.partyId) {
    const [[p]] = await pool.query('SELECT id, name FROM wms_parties WHERE id = ?', [input.partyId]);
    if (!p) throw new AppError('Selected customer / vendor was not found.', 400);
    party = p;
  }

  // Every bill is with somebody: a sale has a customer, a purchase has a vendor.
  // The screens already require one; without this the API would save a bill whose
  // party is blank, and the printed slip would carry no name.
  if (!party) throw new AppError(input.transactionType === 'Sales' ? 'Select the customer for a sales bill.' : 'Select the vendor for a purchase bill.', 400);

  const conn = await pool.getConnection();
  const locks = [];
  // named locks, always taken in the same order (vehicle, stock, bill series) so they cannot deadlock
  const lock = async (name) => {
    const key = name.slice(0, 60);
    const [[g]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [key]);
    if (!Number(g.ok)) throw new AppError('The system is busy. Try again.', 503);
    locks.push(key);
  };
  try {
    // one save at a time per vehicle, so a double click cannot make two bills
    const plate = vehicle.replace(/[ -]/g, '');
    await lock(`wb:${plate}`);
    const [[dupe]] = await conn.query(
      `SELECT bill_no AS billNo FROM wms_weighments WHERE REPLACE(REPLACE(vehicle_number, ' ', ''), '-', '') = ? AND transaction_type = ? AND gross_weight = ? AND tare_weight = ? AND material_weight = ?
          AND COALESCE(party_name, '') = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 30 SECOND LIMIT 1`,
      [plate, input.transactionType, gross, tare, materialWeight, party?.name ?? '']);
    if (dupe) throw new AppError(`The same bill was just saved as ${dupe.billNo}.`, 409);
    // A sale of more than the stock on hand asks for an explicit OK (the stock figures can be behind the real godown).
    if (input.transactionType === 'Sales' && !input.allowShortage) {
      await lock(`st:${locationId}`); // one sale at a time per location, so two sales cannot both use the same stock
      const need = new Map();
      for (const it of items) {
        const nm = String(it.materialName).trim();
        const sum = need.get(nm) || { kg: 0, bales: 0 };
        need.set(nm, { kg: r2(sum.kg + it.materialWeight), bales: sum.bales + (BALE_MATERIALS.includes(nm) ? Number(it.bales) : 0) });
      }
      const short = [];
      for (const [nm, want] of need) {
        const have = await stockOnHand(locationId, nm, conn);
        if (want.kg > have.weight + 0.001) short.push({ materialName: nm, available: r2(have.weight), needed: want.kg });
        else if (want.bales > have.bales) short.push({ materialName: `${nm} (bales)`, available: have.bales, needed: want.bales });
      }
      if (short.length) throw new AppError(`Not enough stock: ${short.map((x) => `${x.materialName} has ${x.available} kg, needs ${x.needed} kg`).join('; ')}.`, 409, { shortage: short });
    }
    await conn.beginTransaction();
    if (saleOrder) {
      // checked again with the row locked, so two people cannot bill the same order
      const [[now]] = await conn.query('SELECT status FROM wms_sale_orders WHERE id = ? FOR UPDATE', [saleOrder.id]);
      if (now?.status !== 'open') throw new AppError('This sale order is closed.', 409);
      // already sold plus this bill must stay within the order, material by material
      const lines = await orderBalance(saleOrder.id, conn);
      const selling = new Map();
      for (const it of items) { const k = String(it.materialName).trim().toLowerCase(); selling.set(k, r2((selling.get(k) || 0) + it.materialWeight)); }
      for (const [k, kg] of selling) {
        const line = lines.get(k);
        if (line && line.qty > 0 && line.delivered + kg > line.qty + 0.001) {
          throw new AppError(`Sale order ${saleOrder.order_no} has ${r2(Math.max(0, line.qty - line.delivered))} kg of ${line.name} left to sell; this bill has ${kg} kg.`, 409);
        }
      }
    }
    // where each weight came from; only the admin may type one (throws otherwise)
    const source = await sourceOfWeights(conn, req, { token: input.photoToken, net, gross, tare, materialWeight, items });
    // <location code>/<GP for purchases, DC for deliveries>/<financial year>/<running number>; continues after the old system's numbers
    const prefix = `${LOCATION_CODES[locationId]}/${input.transactionType === 'Sales' ? 'DC' : 'GP'}/${financialYear()}/`;
    await lock(`bn:${prefix}`); // numbers are given one at a time per series (a range lock on the table deadlocked)
    const [[last]] = await conn.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(bill_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_weighments WHERE bill_no LIKE ?", [`${prefix}%`]);
    const [[old]] = await conn.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(bill_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_trans_bills WHERE bill_no LIKE ?", [`${prefix}%`]);
    // the counter only goes up, so the number of a deleted bill is not given to another bill
    await conn.query('INSERT IGNORE INTO wms_bill_counters (prefix, last_no) VALUES (?, 0)', [prefix]);
    const [[ctr]] = await conn.query('SELECT last_no FROM wms_bill_counters WHERE prefix = ? FOR UPDATE', [prefix]);
    const nextNo = Math.max(Number(ctr.last_no), Number(last.mx), Number(old.mx)) + 1;
    await conn.query('UPDATE wms_bill_counters SET last_no = ? WHERE prefix = ?', [nextNo, prefix]);
    const billNo = `${prefix}${String(nextNo).padStart(5, '0')}`;
    const [result] = await conn.query(
      `INSERT INTO wms_weighments
         (bill_no, vehicle_number, transaction_type, location_type, party_id, partner_id, party_name, sale_order_id, entry_kind, direction, supervisor_name,
          weighbridge, gross_weight, tare_weight, material_weight, remarks, eway_bill_no, created_by, in_time, out_time, created_by_name, gross_source, tare_source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        billNo, vehicle, input.transactionType, input.locationType, party?.id ?? null, partnerId, party?.name ?? null, saleOrder?.id ?? null, saleOrder ? 'sale' : net ? 'net' : 'gross', direction,
        supervisorName, input.weighbridge, gross, tare, materialWeight,
        remarks || null,
        eway || null, req.user.dbId ?? null, ...weighingTimes(input.weighedAt), req.user.username ?? null, source.gross, source.tare,
      ]
    );
    const id = result.insertId;

    // The photos were taken when each weight was read, so they already exist
    // against this entry's token; saving the bill is what claims them.
    if (input.photoToken) {
      await assertOwnPhotos(String(input.photoToken), req.user);
      await attachToWeighment(String(input.photoToken), id, conn);
    }

    await claimReadings(conn, source.readingIds, id);

    // the rate is the master's (or the sale order's); only the admin or another application may send one.
    // A person's own price goes in Rate Adjust, as on the screen.
    const ownRate = Boolean(req.apiClient) || req.user.role === ROLES.ADMIN;
    let before = 0; // weight already taken off the lorry by the lines above
    for (const [index, it] of items.entries()) {
      const rate = ownRate ? it.rate : await lineRate(conn, { saleOrderId: saleOrder?.id, name: it.materialName, transactionType: input.transactionType, partnerId, locationId });
      const adjust = it.rateAdjust;
      // A material weighed on its own carries the bridge it was weighed on and
      // the weight still on the lorry before it came off. Without this every
      // row on the printed slip would repeat the bill's own bridge and gross.
      const itemBridge = BRIDGES.includes(it.weighbridge) ? it.weighbridge : input.weighbridge;
      // a line's gross is the lorry's gross, or what was still on it after the lines above
      const left = r2(Math.max(0, gross - before));
      const sent = r2(num(it.grossWeight));
      const itemGross = !net && Math.abs(sent - left) <= 0.01 ? left : gross;
      before = r2(before + it.materialWeight);
      await conn.query(
        `INSERT INTO wms_weighment_items
           (weighment_id, material_id, material_type, material_name, weighbridge, gross_weight,
            material_weight, rate, rate_adjust, final_rate, moisture, bales, weight_source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, it.materialId || null, it.materialType || null, String(it.materialName || '').slice(0, 150) || 'Material',
          itemBridge, itemGross, it.materialWeight, rate, adjust, adjust || rate, it.moisture, BALE_MATERIALS.includes(String(it.materialName).trim()) && Number(it.bales) > 0 ? Number(it.bales) : null,
          source.items[index],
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
        const kg = it.materialWeight;
        const bales = isBale ? Math.trunc(num(it.bales)) : 0;
        await conn.query(
          `INSERT INTO wms_stock_entries (entry_date, location_id, kind, item_id, item_name, bale_count, weight, source, note)
           VALUES (DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), ?, ?, ?, ?, ?, ?, 'weighment', ?)`,
          [locationId, isBale ? 'bale' : 'loose', item?.id ?? null, name.slice(0, 120), sign * bales, sign * kg, `w:${id}`]
        );
      }
    }

    // the order closes only when every line has been delivered in full
    if (saleOrder) {
      const lines = [...(await orderBalance(saleOrder.id, conn)).values()];
      if (lines.every((l) => (l.qty > 0 ? l.delivered >= l.qty - 0.001 : l.delivered > 0))) {
        await conn.query("UPDATE wms_sale_orders SET status = 'closed' WHERE id = ?", [saleOrder.id]);
      }
    }

    await recordAudit({
      req, conn, module: 'wms', action: 'weighment_created',
      summary: `Weighment ${billNo} finished for vehicle ${vehicle} (${input.transactionType}, net ${materialWeight} kg)${source.note}`,
      recordType: 'wms_weighments', recordId: id, recordLabel: billNo,
      newValues: { grossSource: source.gross, tareSource: source.tare, itemSources: source.items },
    });
    await conn.commit();
    return getWeighment(id);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    for (const k of locks) await conn.query('SELECT RELEASE_LOCK(?)', [k]).catch(() => {});
    conn.release();
  }
}

/** F3: record the Eway bill number and dispatch time of a finished weighment. */
export async function updateDispatch(id, { ewayBillNo, dispatchedAt }, req) {
  const eway = v.str(ewayBillNo, 30, 'Eway bill number', { required: true, pattern: /^[A-Za-z0-9 \-/]+$/, patternMessage: 'Eway bill number may have letters, digits, space, - and / only.' });
  const when = dispatchedAt ? new Date(dispatchedAt) : new Date();
  if (Number.isNaN(when.getTime())) throw new AppError('Dispatch date is not valid.', 400);
  const before = await getWeighment(id);
  if (before.status === 'confirmed') throw new AppError('A confirmed bill cannot be changed. Revoke it first.', 409);
  if (when.getTime() > Date.now() + 864e5) throw new AppError('Dispatch time cannot be in the future.', 400);
  if (when.getTime() < new Date(before.createdAt).getTime() - 864e5) throw new AppError('Dispatch time cannot be before the bill was made.', 400);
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
export async function listSaleOrders({ includeClosed = false } = {}) {
  const [orders] = await pool.query(
    `SELECT so.id, so.order_no AS orderNo, so.order_date AS orderDate, so.party_id AS partyId, so.status, p.name AS customerName, IF(p.code REGEXP '^BP[0-9]+$', CAST(SUBSTRING(p.code, 3) AS UNSIGNED), NULL) AS partnerId,
            so.vehicle_no AS vehicleNo, so.weigh_type AS weighType, so.weighbridge, so.remarks
       FROM wms_sale_orders so JOIN wms_parties p ON p.id = so.party_id
      ${includeClosed ? '' : "WHERE so.status = 'open'"} ORDER BY so.order_date DESC, so.id DESC`
  );
  if (orders.length === 0) return [];
  const [items] = await pool.query(
    `SELECT sale_order_id AS saleOrderId, material_id AS materialId, item_name AS itemName, qty, rate
       FROM wms_sale_order_items WHERE sale_order_id IN (?) ORDER BY id`,
    [orders.map((o) => o.id)]
  );
  return Promise.all(orders.map(async (o) => {
    const balance = await orderBalance(o.id);
    return {
      ...o,
      items: items.filter((i) => i.saleOrderId === o.id).map((i) => {
        const line = balance.get(String(i.itemName).trim().toLowerCase());
        return { ...i, delivered: line.delivered, balance: r2(Math.max(0, line.qty - line.delivered)) };
      }),
    };
  }));
}

/**
 * A new sale order for a customer of the Business Partner master. Sale orders point at wms_parties, so the customer is
 * kept there under the code BP<partner id>; the bill made from the order is then linked to the partner again.
 */
export async function createSaleOrder(input, req) {
  const [[bp]] = await pool.query("SELECT id, party_name AS name FROM wms_business_partners WHERE id = ? AND status = 'Active'", [Number(input.partnerId) || 0]);
  if (!bp) throw new AppError('Select the customer.', 400);
  const orderDate = v.date(input.orderDate, 'Order date', { yearsBack: 1, daysAhead: 30 });
  const lines = Array.isArray(input.items) ? input.items : [];
  if (!lines.length) throw new AppError('Add at least one material.', 400);
  if (lines.length > 100) throw new AppError('Too many materials on one order (most 100).', 400);
  const items = [];
  for (const line of lines) {
    const name = v.str(line.materialName, 150, 'Material name');
    const [[found]] = await pool.query(
      'SELECT id, name FROM wms_items WHERE name = ? UNION ALL SELECT id + 1000000, name FROM wms_materials WHERE name = ? AND is_active = 1 LIMIT 1', [name, name]);
    const bale = BALE_MATERIALS.indexOf(name);
    const m = found || (bale >= 0 ? { id: 2000000 + bale, name } : null);
    if (!m) throw new AppError(`Material "${name || ''}" is not in the material list.`, 400);
    if (items.some((i) => i.name === m.name)) throw new AppError('The same material is on the order twice.', 400);
    items.push({ id: m.id, name: m.name, qty: r2(v.number(line.qty, 'Quantity', { min: 0.01, max: 10_000_000 })), rate: r2(v.number(line.rate || 0, 'Rate', { min: 0, max: 10_000_000 })) });
  }
  const prefix = `SO/${financialYear()}/`;
  const conn = await pool.getConnection();
  let locked = false;
  try {
    const [[g]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [`so:${prefix}`]);
    if (!Number(g.ok)) throw new AppError('The system is busy. Try again.', 503);
    locked = true;
    await conn.beginTransaction();
    let [[party]] = await conn.query('SELECT id FROM wms_parties WHERE code = ?', [`BP${bp.id}`]);
    if (party) await conn.query('UPDATE wms_parties SET name = ?, is_active = 1 WHERE id = ?', [bp.name.slice(0, 150), party.id]);
    else {
      const [p] = await conn.query("INSERT INTO wms_parties (code, name, kind) VALUES (?, ?, 'customer')", [`BP${bp.id}`, bp.name.slice(0, 150)]);
      party = { id: p.insertId };
    }
    const [[last]] = await conn.query("SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(order_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_sale_orders WHERE order_no LIKE ?", [`${prefix}%`]);
    const orderNo = `${prefix}${String(Number(last.mx) + 1).padStart(4, '0')}`;
    const [r] = await conn.query('INSERT INTO wms_sale_orders (order_no, order_date, party_id) VALUES (?, ?, ?)', [orderNo, orderDate, party.id]);
    await conn.query('INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty, rate) VALUES ?', [items.map((i) => [r.insertId, i.id, i.name, i.qty, i.rate])]);
    await recordAudit({ req, conn, module: 'wms', action: 'sale_order_created', summary: `Sale order ${orderNo} created for ${bp.name}`, recordType: 'wms_sale_orders', recordId: r.insertId, recordLabel: orderNo });
    await conn.commit();
    return { id: r.insertId, orderNo };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    if (locked) await conn.query('SELECT RELEASE_LOCK(?)', [`so:${prefix}`]).catch(() => {});
    conn.release();
  }
}

/** Only an order that has not been billed can be removed. */
export async function deleteSaleOrder(id, req) {
  const [[so]] = await pool.query('SELECT id, order_no AS orderNo FROM wms_sale_orders WHERE id = ?', [id]);
  if (!so) throw new AppError('Sale order not found.', 404);
  // a part delivered order is still open, but its bills point at it
  const [r] = await pool.query("DELETE FROM wms_sale_orders WHERE id = ? AND status = 'open' AND NOT EXISTS (SELECT 1 FROM wms_weighments w WHERE w.sale_order_id = ?)", [id, id]);
  if (!r.affectedRows) throw new AppError('This sale order is billed. Delete its bill first.', 409);
  await recordAudit({ req, module: 'wms', action: 'sale_order_deleted', summary: `Sale order ${so.orderNo} deleted`, recordType: 'wms_sale_orders', recordId: id, recordLabel: so.orderNo });
  return { id };
}

/** "Confirm" button: locks a finished bill. */
export async function confirmWeighment(id, req) {
  const w = await getWeighment(id);
  const [r] = await pool.query("UPDATE wms_weighments SET status = 'confirmed', confirmed_at = NOW() WHERE id = ? AND status <> 'confirmed'", [id]);
  if (!r.affectedRows) throw new AppError('This bill is already confirmed.', 400);
  await recordAudit({
    req, module: 'wms', action: 'weighment_confirmed', summary: `Bill ${w.billNo} confirmed`,
    recordType: 'wms_weighments', recordId: id, recordLabel: w.billNo,
  });
  return getWeighment(id);
}

/** Delete column in the search list: only bills that are not confirmed yet. */
export async function deleteWeighment(id, req, { force = false } = {}) {
  const w = await getWeighment(id);
  if (w.status === 'confirmed') throw new AppError('A confirmed bill cannot be deleted.', 400);
  const [moved] = await pool.query("SELECT location_id AS locationId, item_name AS name, weight FROM wms_stock_entries WHERE source = 'weighment' AND note = ?", [`w:${id}`]);
  // the stock the bill moved goes back
  await withStockLock(moved[0]?.locationId ?? 0, async (conn) => {
    if (!force && moved.length) await assertCanRemove(moved[0].locationId, moved, conn);
    try {
      await conn.beginTransaction();
      // checked again with the row locked: it may have been confirmed or deleted a moment ago
      const [[now]] = await conn.query('SELECT status FROM wms_weighments WHERE id = ? FOR UPDATE', [id]);
      if (!now) throw new AppError('Weighment not found.', 404);
      if (now.status === 'confirmed') throw new AppError('A confirmed bill cannot be deleted.', 400);
      await conn.query("DELETE FROM wms_stock_entries WHERE source = 'weighment' AND note = ?", [`w:${id}`]);
      await conn.query('DELETE FROM wms_weighments WHERE id = ?', [id]);
      // a sale order whose bill is removed can be billed again
      if (w.saleOrderId) await conn.query("UPDATE wms_sale_orders SET status = 'open' WHERE id = ?", [w.saleOrderId]);
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    }
  });
  await recordAudit({
    req, module: 'wms', action: 'weighment_deleted', summary: `Bill ${w.billNo} (vehicle ${w.vehicleNumber}) deleted`,
    recordType: 'wms_weighments', recordId: id, recordLabel: w.billNo,
    oldValues: { billNo: w.billNo, vehicleNumber: w.vehicleNumber, materialWeight: w.materialWeight },
  });
  return { id };
}

/** Type-ahead for the weighment party box: all active partners from the Business Partner master. */
export async function searchPartners({ kind = 'customer', q = '', locationId: asked } = {}, req) {
  const like = `%${String(q).trim()}%`;
  if (kind === 'vendor') {
    // Vendors are numbered by the location they belong to: 10S01, 10S02 and so
    // on at Bhosari-pune. A weighbridge only buys from its own location's
    // vendors, so only that series is offered.
    const locationId = await resolveLocation({ locationId: asked }, req || {});
    const [rows] = await pool.query(
      `SELECT id, party_name AS name, party_type AS type, gstin, 'partner' AS source FROM wms_business_partners
        WHERE status = 'Active' AND party_type = 'Vendor' AND party_name LIKE ? AND party_name LIKE ?
        ORDER BY party_name LIMIT 10000`,
      [`${locationId}S%`, like]
    );
    // Material also comes in from the company's own godowns, so they are offered
    // here too, listed first. They live in a different master from the vendors,
    // which is what `source` tells the screen that sends the pick back.
    const [godowns] = await pool.query(
      `SELECT id, name, 'Godown' AS type, NULL AS gstin, 'godown' AS source FROM wms_parties
        WHERE is_active = 1 AND kind = 'godown' AND name LIKE ? ORDER BY name`,
      [like]
    );
    return [...godowns, ...rows];
  }
  // every active partner in the master; the type that fits the transaction comes first
  const [rows] = await pool.query(
    `SELECT id, party_name AS name, party_type AS type, gstin FROM wms_business_partners
      WHERE status = 'Active' AND party_name LIKE ? ORDER BY party_type = 'Customer' DESC, party_name LIMIT 10000`,
    [like]
  );
  return rows;
}
