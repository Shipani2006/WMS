/**
 * Pulling sale orders from Zoho Books into WMS.
 *
 * Orders are raised in Books, never in WMS, so this is a one-way read: nothing
 * here writes back to Zoho. An order is matched to a party and its lines to
 * materials by Zoho's own ids first, falling back to a trimmed, case-insensitive
 * name match; the id is then remembered so a later rename in Books cannot break
 * the link. An order whose customer or items cannot be matched is skipped with a
 * reason rather than half-saved, and the whole run is recorded so a schedule that
 * has quietly stopped working is visible.
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import * as zoho from './zoho.client.js';

export { isConfigured } from './zoho.client.js';

const norm = (s) => String(s || '').trim().toLowerCase();


/**
 * A custom field from Zoho Books. Books exposes them twice: as a
 * custom_field_hash keyed cf_<label>, and as a custom_fields array. Both are
 * tried, and the label is matched loosely, so "Vehicle No" and "vehicle_number"
 * both find the same field.
 */
function customField(order, ...labels) {
  const wanted = labels.map((l) => norm(l).replace(/[^a-z0-9]/g, ''));
  const hash = order.custom_field_hash || {};
  for (const [key, value] of Object.entries(hash)) {
    const k = norm(key).replace(/^cf/, '').replace(/[^a-z0-9]/g, '');
    if (wanted.includes(k) && String(value || '').trim()) return String(value).trim();
  }
  for (const f of order.custom_fields || []) {
    const k = norm(f.label || f.api_name || '').replace(/[^a-z0-9]/g, '');
    if (wanted.includes(k) && String(f.value || '').trim()) return String(f.value).trim();
  }
  return '';
}

/** Load / Empty, when Books says so; anything else is left for the operator. */
function weighType(raw) {
  const v = norm(raw);
  if (v.startsWith('load')) return 'Load';
  if (v.startsWith('empty') || v.startsWith('tare')) return 'Empty';
  return null;
}

/**
 * Everything worth the weighbridge operator seeing, gathered into one line:
 * the driver and his number, the PO, the delivery method and whatever was
 * typed in the Books notes. Labelled, so the operator can tell them apart.
 */
function buildRemarks(order) {
  const bits = [];
  const add = (label, value) => { if (String(value || '').trim()) bits.push(`${label}: ${String(value).trim()}`); };
  // Books carries one free-text "Remarks" field holding the driver and the PO,
  // e.g. "DRIVER +919688227828 PO : NSA/401/132142"; it is passed through as it
  // stands rather than picked apart, so nothing in it is lost.
  const booksRemarks = customField(order, 'Remarks', 'Remark');
  if (booksRemarks) bits.push(booksRemarks);
  add('Driver', customField(order, 'Driver Name', 'Driver'));
  add('Driver No', customField(order, 'Driver No', 'Driver Number', 'Driver Mobile', 'Driver Phone'));
  add('PO', order.reference_number || customField(order, 'PO No', 'PO Number', 'Purchase Order'));
  add('Despatch', customField(order, 'Despatch Through', 'Dispatch Through', 'Transporter', 'Transport'));
  add('Destination', customField(order, 'Destination'));
  add('Delivery', order.delivery_method);
  add('Note', order.notes);
  return bits.join(' | ').slice(0, 500) || null;
}

/** Zoho's statuses are many; WMS only cares whether the order is still open. */
function mapStatus(zohoStatus) {
  return ['closed', 'void', 'cancelled'].includes(norm(zohoStatus)) ? 'closed' : 'open';
}

/** The WMS party for a Zoho customer: by remembered id, else by name. */
async function matchParty(conn, order) {
  const zid = String(order.customer_id || '');
  if (zid) {
    const [[byId]] = await conn.query('SELECT id FROM wms_parties WHERE zoho_customer_id = ? LIMIT 1', [zid]);
    if (byId) return byId.id;
  }
  const name = norm(order.customer_name);
  if (!name) return 0;
  const [[byName]] = await conn.query('SELECT id FROM wms_parties WHERE LOWER(TRIM(name)) = ? LIMIT 1', [name]);
  if (!byName) {
    // the customer master is Business Partner; bring the match across the way raising a WMS sale order does
    const [[bp]] = await conn.query(
      "SELECT id, party_name AS name FROM wms_business_partners WHERE status = 'Active' AND LOWER(TRIM(party_name)) = ? LIMIT 1", [name]);
    if (!bp) return 0;
    const code = `BP${bp.id}`;
    let [[party]] = await conn.query('SELECT id FROM wms_parties WHERE code = ?', [code]);
    if (!party) {
      const [made] = await conn.query("INSERT INTO wms_parties (code, name, kind) VALUES (?, ?, 'customer')", [code, bp.name.slice(0, 150)]);
      party = { id: made.insertId };
    }
    if (zid) await conn.query('UPDATE wms_parties SET zoho_customer_id = ? WHERE id = ? AND zoho_customer_id IS NULL', [zid, party.id]);
    return party.id;
  }
  // Remember the id, so renaming the customer in Books does not break this later.
  if (zid) await conn.query('UPDATE wms_parties SET zoho_customer_id = ? WHERE id = ? AND zoho_customer_id IS NULL', [zid, byName.id]);
  return byName.id;
}

/**
 * The WMS material for a Zoho line item: by remembered id, else by name.
 * Zoho sells the item codes of wms_items ("2100-TW BALE"), so that table is
 * tried first; wms_materials is the fallback, carrying the +1000000 offset
 * getOptions() gives it, so the id matches what the Sales screen lists.
 */
const MATERIAL_OFFSET = 1000000;

async function matchMaterial(conn, line) {
  const zid = String(line.item_id || '');
  if (zid) {
    const [[item]] = await conn.query('SELECT id, name FROM wms_items WHERE zoho_item_id = ? LIMIT 1', [zid]);
    if (item) return item;
    const [[mat]] = await conn.query('SELECT id, name FROM wms_materials WHERE zoho_item_id = ? LIMIT 1', [zid]);
    if (mat) return { id: mat.id + MATERIAL_OFFSET, name: mat.name };
  }
  const name = norm(line.name);
  if (!name) return null;

  const [[item]] = await conn.query('SELECT id, name FROM wms_items WHERE LOWER(TRIM(name)) = ? LIMIT 1', [name]);
  if (item) {
    if (zid) await conn.query('UPDATE wms_items SET zoho_item_id = ? WHERE id = ? AND zoho_item_id IS NULL', [zid, item.id]);
    return item;
  }
  const [[mat]] = await conn.query('SELECT id, name FROM wms_materials WHERE LOWER(TRIM(name)) = ? LIMIT 1', [name]);
  if (mat) {
    if (zid) await conn.query('UPDATE wms_materials SET zoho_item_id = ? WHERE id = ? AND zoho_item_id IS NULL', [zid, mat.id]);
    return { id: mat.id + MATERIAL_OFFSET, name: mat.name };
  }
  return null;
}

/**
 * Save one Zoho order. Returns 'created', 'updated', or a reason it was skipped.
 * An order already weighed against is never rewritten: its lines are in use.
 */
async function saveOrder(conn, order) {
  const orderNo = String(order.salesorder_number || '').trim();
  if (!orderNo) return { skipped: 'The order has no number in Zoho Books.' };

  const partyId = await matchParty(conn, order);
  if (!partyId) return { skipped: `No WMS party matches the customer "${order.customer_name || 'unknown'}".` };

  const lines = Array.isArray(order.line_items) ? order.line_items : [];
  if (lines.length === 0) return { skipped: 'The order has no line items.' };

  const matched = [];
  for (const line of lines) {
    const material = await matchMaterial(conn, line);
    if (!material) return { skipped: `No WMS material matches the item "${line.name || 'unknown'}".` };
    matched.push({ material, qty: Number(line.quantity) || 0, rate: Number(line.rate) || 0 });
  }

  const zid = String(order.salesorder_id || '') || null;
  const date = String(order.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const status = mapStatus(order.status);
  const vehicle = (customField(order, 'Vehicle No', 'Vehicle Number', 'Vehicle') || '').slice(0, 20) || null;
  const wType = weighType(customField(order, 'Weigh Type', 'Weighment Type', 'Type'));
  const bridge = (customField(order, 'Weighment', 'Weighbridge', 'Weighment Name') || '').slice(0, 50) || null;
  const remarks = buildRemarks(order);

  const [[existing]] = await conn.query(
    'SELECT id FROM wms_sale_orders WHERE zoho_salesorder_id = ? OR order_no = ? LIMIT 1',
    [zid, orderNo]
  );

  if (!existing) {
    const [res] = await conn.query(
      `INSERT INTO wms_sale_orders
         (order_no, zoho_salesorder_id, order_date, party_id, vehicle_no, weigh_type, weighbridge, remarks, status, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [orderNo.slice(0, 40), zid, date, partyId, vehicle, wType, bridge, remarks, status]
    );
    for (const m of matched) {
      await conn.query(
        'INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty, rate) VALUES (?, ?, ?, ?, ?)',
        [res.insertId, m.material.id, m.material.name.slice(0, 150), m.qty, m.rate]
      );
    }
    return { created: true };
  }

  // A weighment already points at this order, so its lines are being worked
  // against: the header may move (an order can be closed in Books) but the
  // lines are left alone rather than pulled from under a bill.
  const [[{ used }]] = await conn.query(
    'SELECT COUNT(*) AS used FROM wms_weighments WHERE sale_order_id = ?', [existing.id]
  );
  await conn.query(
    `UPDATE wms_sale_orders SET order_no = ?, zoho_salesorder_id = ?, order_date = ?, party_id = ?,
       vehicle_no = ?, weigh_type = ?, weighbridge = ?, remarks = ?,
       status = IF(? > 0 AND status = 'closed', 'closed', ?), synced_at = NOW() WHERE id = ?`,
    // an order already billed here stays closed even while Books still shows it open
    [orderNo.slice(0, 40), zid, date, partyId, vehicle, wType, bridge, remarks, used, status, existing.id]
  );
  if (!used) {
    await conn.query('DELETE FROM wms_sale_order_items WHERE sale_order_id = ?', [existing.id]);
    for (const m of matched) {
      await conn.query(
        'INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty, rate) VALUES (?, ?, ?, ?, ?)',
        [existing.id, m.material.id, m.material.name.slice(0, 150), m.qty, m.rate]
      );
    }
  }
  return { updated: true };
}

/**
 * Pull the sale orders. Safe to run again: orders are matched on Zoho's id, or
 * failing that the order number, so a repeat run updates instead of duplicating.
 */
export async function sync({ modifiedSince = '', trigger = 'schedule' } = {}) {
  if (!zoho.isConfigured()) throw new AppError('Zoho Books is not configured.', 503);

  const [run] = await pool.query(
    "INSERT INTO wms_zoho_sync_runs (started_at, status) VALUES (NOW(), 'running')"
  );
  const runId = run.insertId;
  const counts = { fetched: 0, created: 0, updated: 0, skipped: 0 };

  try {
    const list = await zoho.salesOrders({ modifiedSince });
    counts.fetched = list.length;

    for (const summary of list) {
      // an order pulled since Books last changed it needs no second read; a skipped one has no row, so it is retried
      const changed = Date.parse(summary.last_modified_time);
      if (changed) {
        const [[same]] = await pool.query('SELECT 1 AS x FROM wms_sale_orders WHERE zoho_salesorder_id = ? AND UNIX_TIMESTAMP(synced_at) > ? LIMIT 1',
          [String(summary.salesorder_id), Math.floor(changed / 1000)]);
        if (same) continue;
      }
      const conn = await pool.getConnection();
      try {
        // The list call omits line items, so each order is read in full.
        const full = (await zoho.salesOrder(summary.salesorder_id)) || summary;
        await conn.beginTransaction();
        const result = await saveOrder(conn, full);
        await conn.commit();
        if (result.created) counts.created += 1;
        else if (result.updated) counts.updated += 1;
        else {
          counts.skipped += 1;
          await pool.query('INSERT INTO wms_zoho_sync_skips (run_id, order_no, reason) VALUES (?, ?, ?)',
            [runId, String(summary.salesorder_number || '').slice(0, 80), result.skipped.slice(0, 255)]);
        }
      } catch (error) {
        await conn.rollback().catch(() => {});
        // One bad order must not stop the run; it is recorded and the rest go on.
        counts.skipped += 1;
        await pool.query('INSERT INTO wms_zoho_sync_skips (run_id, order_no, reason) VALUES (?, ?, ?)',
          [runId, String(summary.salesorder_number || '').slice(0, 80), String(error.message).slice(0, 255)]);
      } finally {
        conn.release();
      }
    }

    await pool.query(
      "UPDATE wms_zoho_sync_runs SET finished_at = NOW(), status = 'ok', fetched = ?, created = ?, updated = ?, skipped = ?, message = ? WHERE id = ?",
      [counts.fetched, counts.created, counts.updated, counts.skipped, `Pulled by ${trigger}.`, runId]
    );
    return { runId, ...counts };
  } catch (error) {
    await pool.query(
      "UPDATE wms_zoho_sync_runs SET finished_at = NOW(), status = 'failed', fetched = ?, created = ?, updated = ?, skipped = ?, message = ? WHERE id = ?",
      [counts.fetched, counts.created, counts.updated, counts.skipped, String(error.message).slice(0, 2000), runId]
    );
    throw error;
  }
}

/** The last few runs, with what each one passed over. */
export async function status({ limit = 5 } = {}) {
  const [runs] = await pool.query(
    'SELECT id, started_at AS startedAt, finished_at AS finishedAt, status, fetched, created, updated, skipped, message FROM wms_zoho_sync_runs ORDER BY id DESC LIMIT ?',
    [Math.min(50, Math.max(1, Math.trunc(Number(limit)) || 5))]
  );
  for (const r of runs) {
    const [skips] = await pool.query('SELECT order_no AS orderNo, reason FROM wms_zoho_sync_skips WHERE run_id = ? LIMIT 50', [r.id]);
    r.skips = skips;
  }
  return { configured: zoho.isConfigured(), runs };
}
