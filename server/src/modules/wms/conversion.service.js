/**
 * WMS > Weighment > Conversion: loose material is weighed and converted into one bale material.
 * One conversion = one row in wms_trans_bale_conversions (the table behind the Bale Conversion Report) plus
 * stock-ledger rows: the weighed loose materials go out, the bale material comes in. Owned by the WMS developer.
 */
import { pool } from '../../config/db.js';
import * as v from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { BALE_MATERIALS, looseReport } from './stock.service.js';
import { LOCATION_CODES, resolveLocation } from './wms.service.js';
import { assertCanRemove, stockLockName, withStockLock } from './stock-guard.js';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const SOURCE = 'conversion';

function financialYear(d = v.istNow()) {
  // India time, whatever the server's own time zone is
  const y = d.getUTCFullYear();
  const s = d.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(s).slice(2)}${String(s + 1).slice(2)}`;
}

/** The location this conversion belongs to: the signed-in person's own godown, or the one they chose. */
async function site(input, req, conn = pool) {
  const id = await resolveLocation(input || {}, req || {});
  const [[loc]] = await conn.query('SELECT id, name FROM wms_locations WHERE id = ? LIMIT 1', [id]);
  if (!loc) throw new AppError('The weighbridge location is not set up.', 500);
  return { ...loc, code: LOCATION_CODES[id] };
}

export async function getOptions() {
  const [items] = await pool.query('SELECT id, name FROM wms_items ORDER BY name');
  return { fromMaterials: items, toMaterials: BALE_MATERIALS, bridges: ['Weighment One', 'Weighment Two'] };
}

/** Latest conversion bills of this site, newest first. deletable = made on this screen (has stock rows). */
export async function listConversions(query = {}, req = {}) {
  const loc = await site(query, req);
  const [rows] = await pool.query(
    `SELECT c.id, c.bill_no AS billNo, DATE_FORMAT(c.bill_date, '%Y-%m-%d') AS billDate, c.from_material AS fromMaterial, c.to_material AS toMaterial, c.weight,
            EXISTS (SELECT 1 FROM wms_stock_entries e WHERE e.source = ? AND e.note COLLATE utf8mb4_unicode_ci = c.bill_no) AS deletable
       FROM wms_trans_bale_conversions c WHERE c.location_id = ? ORDER BY c.id DESC LIMIT 50`,
    [SOURCE, loc.id]
  );
  return rows.map((r) => ({ ...r, weight: Number(r.weight), deletable: !!r.deletable }));
}

async function namedLock(conn, name) {
  // one at a time for the same series / stock; a range lock on the table deadlocked when two people saved together
  const [[g]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [name]);
  if (!Number(g.ok)) throw new AppError('The system is busy. Try again.', 503);
}

export async function createConversion(input, req) {
  const toMaterial = String(input.toMaterial || '').trim();
  if (!BALE_MATERIALS.includes(toMaterial)) throw new AppError('Select the material to convert to.', 400);
  const list = Array.isArray(input.items) ? input.items : [];
  if (list.length === 0) throw new AppError('Add at least one material to convert.', 400);
  if (list.length > 100) throw new AppError('Too many rows.', 400);

  const rows = list.map((it) => ({ name: String(it.materialName || '').trim(), weight: r2(n(it.weight)) }));
  if (rows.some((r) => !r.name)) throw new AppError('Select the material in every row.', 400);
  if (rows.some((r) => !Number.isFinite(r.weight) || r.weight <= 0)) throw new AppError('Weight must be more than 0.', 400);
  if (rows.some((r) => r.weight > 1_000_000)) throw new AppError('Weight is too large (most 1,000,000 kg per row).', 400);
  const names = [...new Set(rows.map((r) => r.name))];
  const [found] = await pool.query('SELECT id, name FROM wms_items WHERE name IN (?)', [names]);
  const ids = new Map(found.map((f) => [f.name, f.id]));
  if (names.some((nm) => !ids.has(nm))) throw new AppError('Unknown material in the list.', 400);
  const total = r2(rows.reduce((a, r) => a + r.weight, 0));
  const fromText = names.join(', ').slice(0, 120);

  const loc = await site(input, req);
  const conn = await pool.getConnection();
  let locked = false;
  const lockName = stockLockName(loc.id); // the same lock as sales, so both cannot use one stock
  try {
    await namedLock(conn, lockName); locked = true;
    await conn.beginTransaction();
    // Stock guard: converting more than the loose stock on hand needs an explicit OK (the app only sees ledger + van sheet stock).
    if (!input.allowShortage) {
      const onHand = await looseReport({ locationIds: [loc.id], itemIds: [...ids.values()], db: conn });
      const have = new Map(onHand.map((o) => [o.materialName, Number(o.weight)]));
      const need = new Map();
      for (const x of rows) need.set(x.name, r2((need.get(x.name) || 0) + x.weight));
      const short = [...need].filter(([nm, w]) => w > (have.get(nm) || 0) + 0.001)
        .map(([nm, w]) => ({ materialName: nm, available: have.get(nm) || 0, needed: w }));
      if (short.length) {
        throw new AppError(`Not enough stock: ${short.map((s) => `${s.materialName} has ${s.available} kg, needs ${s.needed} kg`).join('; ')}.`, 409, { shortage: short });
      }
    }
    const prefix = `${loc.code}/ASM/${financialYear()}/`;
    // the counter only goes up, so the number of a deleted conversion is not given to another one
    const [[m]] = await conn.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(bill_no, '/', -1) AS UNSIGNED)), 0) AS mx FROM wms_trans_bale_conversions WHERE bill_no LIKE ?", [`${prefix}%`]);
    await conn.query('INSERT IGNORE INTO wms_bill_counters (prefix, last_no) VALUES (?, 0)', [prefix]);
    const [[ctr]] = await conn.query('SELECT last_no FROM wms_bill_counters WHERE prefix = ? FOR UPDATE', [prefix]);
    // starts from the highest number already used, so a database that has conversions from before keeps its series
    const nextNo = Math.max(Number(ctr.last_no), Number(m.mx)) + 1;
    await conn.query('UPDATE wms_bill_counters SET last_no = ? WHERE prefix = ?', [nextNo, prefix]);
    const billNo = `${prefix}${String(nextNo).padStart(4, '0')}`;
    const [r] = await conn.query(
      "INSERT INTO wms_trans_bale_conversions (bill_no, location_id, bill_date, from_material, to_material, bale_count, weight, status) VALUES (?, ?, DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), ?, ?, 1, ?, 'Open')",
      [billNo, loc.id, fromText, toMaterial, total]
    );
    const ledger = rows.map((x) => [loc.id, 'loose', ids.get(x.name), x.name, 0, -x.weight, SOURCE, billNo]);
    ledger.push([loc.id, 'bale', null, toMaterial, 1, total, SOURCE, billNo]);
    await conn.query('INSERT INTO wms_stock_entries (location_id, kind, item_id, item_name, bale_count, weight, source, note, entry_date) VALUES ?',
      [ledger.map((l) => [...l, v.istNow().toISOString().slice(0, 10)])]);
    await recordAudit({ req, conn, module: 'wms', action: 'conversion_created', summary: `Conversion ${billNo}: ${fromText} to ${toMaterial}, ${total} kg`, recordType: 'wms_trans_bale_conversions', recordId: r.insertId, recordLabel: billNo });
    await conn.commit();
    return { id: r.insertId, billNo, weight: total, toMaterial };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    if (locked) await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    conn.release();
  }
}

export async function deleteConversion(id, req, { force = false } = {}) {
  const [[c]] = await pool.query('SELECT id, bill_no AS billNo, weight, location_id AS locationId FROM wms_trans_bale_conversions WHERE id = ?', [id]);
  if (!c) throw new AppError('Conversion bill not found.', 404);
  return withStockLock(c.locationId, async (conn) => {
    // the bales it made leave the stock again
    if (!force) {
      const [made] = await conn.query("SELECT item_name AS name, weight FROM wms_stock_entries WHERE source = ? AND note = ? AND weight > 0", [SOURCE, c.billNo]);
      await assertCanRemove(c.locationId, made, conn);
    }
    try {
      await conn.beginTransaction();
      const [del] = await conn.query('DELETE FROM wms_stock_entries WHERE source = ? AND note = ?', [SOURCE, c.billNo]);
      if (del.affectedRows === 0) throw new AppError('This bill was imported from the old system and cannot be deleted here.', 409);
      await conn.query('DELETE FROM wms_trans_bale_conversions WHERE id = ?', [id]);
      await recordAudit({ req, conn, module: 'wms', action: 'conversion_deleted', summary: `Conversion ${c.billNo} deleted`, recordType: 'wms_trans_bale_conversions', recordId: id, recordLabel: c.billNo });
      await conn.commit();
      return { id };
    } catch (e) {
      await conn.rollback();
      throw e;
    }
  });
}
