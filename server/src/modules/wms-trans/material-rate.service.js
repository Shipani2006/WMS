/** WMS Trans > Masters > Material Rate Update: rates of items per location / partner / transaction type. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

export const PARTNER_TYPES = ['Individual Items', 'Customer', 'Vendor'];
export const TRANSACTION_TYPES = ['Purchase', 'Sales'];
const MAX_RATE = 9999999.99;

const fail = (errors, status = 400) => new AppError('Check the highlighted fields.', status, { errors });

/** Checks a (location, partner type, partner, transaction type) choice and returns it in a clean form. */
async function scope(q) {
  const errors = {};
  const locationId = Number(q.locationId) || 0;
  const partnerType = q.partnerType;
  const transactionType = q.transactionType;
  let partyId = 0;
  let partyName = 'All individuals';
  const [[loc]] = await pool.query('SELECT id, name FROM wms_locations WHERE id = ?', [locationId]);
  if (!loc) errors.locationId = 'Choose a location';
  if (!PARTNER_TYPES.includes(partnerType)) errors.partnerType = 'Choose a business partner type';
  if (!TRANSACTION_TYPES.includes(transactionType)) errors.transactionType = 'Choose a transaction type';
  if (!errors.partnerType && partnerType !== 'Individual Items') {
    const [[party]] = await pool.query('SELECT id, party_name AS name FROM wms_business_partners WHERE id = ? AND party_type = ?', [Number(q.partyId) || 0, partnerType]);
    if (!party) errors.partyId = `Choose a ${partnerType.toLowerCase()}`;
    else { partyId = party.id; partyName = party.name; }
  }
  if (Object.keys(errors).length) throw fail(errors);
  return { locationId, locationName: loc.name, partnerType, partyId, partyName, transactionType };
}

const label = (s) => `${s.locationName} / ${s.partnerType}${s.partyId ? ` / ${s.partyName}` : ''} / ${s.transactionType}`;

/** Partners to pick from: of that type, at that location or with no location. Typing narrows the list. */
export async function lookupPartners({ type, locationId, q }) {
  if (!['Customer', 'Vendor'].includes(type)) return [];
  const text = (typeof q === 'string' ? q.trim() : '').slice(0, 80);
  const [rows] = await pool.query(
    `SELECT id, party_name AS name FROM wms_business_partners
      WHERE party_type = ? AND status = 'Active' AND (location_id = ? OR location_id IS NULL) AND party_name LIKE ?
      ORDER BY party_name LIMIT 20`,
    [type, Number(locationId) || 0, `%${text.replace(/[\\%_]/g, '\\$&')}%`]
  );
  return rows;
}

/** Every item with its rate for the choice (rate is null where none is set yet). */
export async function getRates(q) {
  const s = await scope(q);
  const [rows] = await pool.query(
    `SELECT i.id AS itemId, i.name, r.rate
       FROM wms_items i
       LEFT JOIN wms_material_rates r ON r.item_id = i.id AND r.location_id = ? AND r.partner_type = ? AND r.party_id = ? AND r.transaction_type = ?
      ORDER BY i.name`,
    [s.locationId, s.partnerType, s.partyId, s.transactionType]
  );
  return rows.map((r) => ({ ...r, rate: r.rate === null ? null : Number(r.rate) }));
}

function cleanRates(list) {
  if (!Array.isArray(list)) throw new AppError('Send the rates as a list.', 400);
  const out = new Map();
  for (const r of list) {
    const itemId = Number(r?.itemId) || 0;
    if (!itemId) continue;
    if (r.rate === null || r.rate === undefined || String(r.rate).trim() === '') { out.set(itemId, null); continue; }
    const n = Number(r.rate);
    if (!Number.isFinite(n) || n < 0 || n > MAX_RATE) throw fail({ rates: `Rate must be a number from 0 to ${MAX_RATE}` });
    out.set(itemId, Math.round(n * 100) / 100);
  }
  return out;
}

const by = (req) => req.user?.username || req.user?.name || null;

/** Saves the rates of a choice: a number sets the rate, empty removes it. */
export async function saveRates(req, body) {
  const s = await scope(body);
  const rates = cleanRates(body.rates);
  const known = new Set((await pool.query('SELECT id FROM wms_items'))[0].map((r) => r.id));
  const unknown = [...rates.keys()].find((id) => !known.has(id));
  if (unknown !== undefined) throw fail({ rates: `Item ${unknown} does not exist` });
  const before = Object.fromEntries((await getRates(body)).map((r) => [r.itemId, r.rate]));
  const conn = await pool.getConnection();
  const changed = {};
  try {
    await conn.beginTransaction();
    for (const [itemId, rate] of rates) {
      if ((before[itemId] ?? null) === rate) continue;
      if (rate === null) {
        await conn.query('DELETE FROM wms_material_rates WHERE location_id=? AND partner_type=? AND party_id=? AND transaction_type=? AND item_id=?', [s.locationId, s.partnerType, s.partyId, s.transactionType, itemId]);
      } else {
        await conn.query(
          `INSERT INTO wms_material_rates (location_id, partner_type, party_id, transaction_type, item_id, rate, updated_by) VALUES (?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE rate = VALUES(rate), updated_by = VALUES(updated_by)`,
          [s.locationId, s.partnerType, s.partyId, s.transactionType, itemId, rate, by(req)]
        );
      }
      changed[itemId] = { from: before[itemId] ?? null, to: rate };
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  const count = Object.keys(changed).length;
  if (count) {
    await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Updated ${count} material rate(s): ${label(s)}`, recordType: 'wms_material_rates', recordId: s.partyId || s.locationId, recordLabel: label(s),
      oldValues: Object.fromEntries(Object.entries(changed).map(([k, v]) => [`item ${k}`, v.from])), newValues: Object.fromEntries(Object.entries(changed).map(([k, v]) => [`item ${k}`, v.to])) });
  }
  return { changed: count };
}

/** "Rate Updated To": copies every rate of one choice onto another choice. */
export async function copyRates(req, body) {
  const from = await scope(body.from || {});
  const to = await scope(body.to || {});
  if (from.locationId === to.locationId && from.partnerType === to.partnerType && from.partyId === to.partyId && from.transactionType === to.transactionType) {
    throw new AppError('Choose a different target to copy the rates to.', 400);
  }
  const [res] = await pool.query(
    `INSERT INTO wms_material_rates (location_id, partner_type, party_id, transaction_type, item_id, rate, updated_by)
     SELECT ?, ?, ?, ?, item_id, rate, ? FROM wms_material_rates WHERE location_id=? AND partner_type=? AND party_id=? AND transaction_type=?
     ON DUPLICATE KEY UPDATE rate = VALUES(rate), updated_by = VALUES(updated_by)`,
    [to.locationId, to.partnerType, to.partyId, to.transactionType, by(req), from.locationId, from.partnerType, from.partyId, from.transactionType]
  );
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM wms_material_rates WHERE location_id=? AND partner_type=? AND party_id=? AND transaction_type=?', [from.locationId, from.partnerType, from.partyId, from.transactionType]);
  if (n === 0) throw new AppError('The source has no rates to copy.', 400);
  await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Copied ${n} material rate(s) from ${label(from)} to ${label(to)}`, recordType: 'wms_material_rates', recordId: to.partyId || to.locationId, recordLabel: label(to), oldValues: null, newValues: { from: label(from), to: label(to), rates: n } });
  return { copied: n, affected: res.affectedRows };
}
