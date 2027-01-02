/**
 * Sends a confirmed bill to Zoho Books: a purchase becomes a Bill, a sale an Invoice.
 * Only totals go to Zoho; weights, photos and bales stay here. Conversions are not posted.
 *
 * Off unless ZOHO_POSTING_ENABLED=true, and then only when the admin presses Post.
 * One row per bill in wms_zoho_postings, and Zoho is searched for the bill number
 * before anything is created, so a retry can never post a bill twice.
 */
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { getWeighment } from '../wms/wms.service.js';
import * as zoho from './zoho.client.js';

const r2 = (x) => Math.round(x * 100) / 100;
const KINDS = {
  Purchase: { kind: 'bill', path: '/bills', list: 'bills', search: 'bill_number', one: 'bill', idKey: 'bill_id', contactType: 'vendor', partyKey: 'vendor_id' },
  Sales: { kind: 'invoice', path: '/invoices', list: 'invoices', search: 'reference_number', one: 'invoice', idKey: 'invoice_id', contactType: 'customer', partyKey: 'customer_id' },
};

export const status = () => ({ enabled: env.zoho.postingEnabled, configured: zoho.isConfigured() });

/** Confirmed bills of the last 90 days that are not in Zoho yet, with any failure. Test bills never appear. */
export async function pending() {
  const [rows] = await pool.query(
    `SELECT w.id, w.bill_no AS billNo, w.transaction_type AS transactionType, w.party_name AS partyName,
            w.material_weight AS materialWeight, w.confirmed_at AS confirmedAt, p.status, p.message
       FROM wms_weighments w LEFT JOIN wms_zoho_postings p ON p.weighment_id = w.id
      WHERE w.status = 'confirmed' AND w.confirmed_at > NOW() - INTERVAL 90 DAY AND COALESCE(p.status, '') <> 'posted'
        AND COALESCE(w.gross_source, '') <> 'simulated' AND COALESCE(w.tare_source, '') <> 'simulated'
        AND NOT EXISTS (SELECT 1 FROM wms_weighment_items i WHERE i.weighment_id = w.id AND i.weight_source = 'simulated')
      ORDER BY w.id DESC LIMIT 200`
  );
  return rows;
}

async function billToSend(id) {
  const w = await getWeighment(id);
  if (w.status !== 'confirmed') throw new AppError('Confirm the bill before posting it to Zoho Books.', 409);
  if (w.isTest) throw new AppError('This is a TEST bill. It cannot be posted.', 409);
  const type = KINDS[w.transactionType];
  // what is paid for: the material less its moisture / rust
  const lines = w.items.map((it) => ({ name: it.materialName, quantity: r2(Math.max(0, Number(it.materialWeight) - Number(it.moisture || 0))), rate: Number(it.finalRate) }))
    .filter((l) => l.quantity > 0);
  if (!lines.length) throw new AppError('This bill has nothing to post.', 409);
  const unpriced = lines.filter((l) => !(l.rate > 0)).map((l) => l.name);
  if (unpriced.length) throw new AppError(`No rate on: ${unpriced.join(', ')}. Set the rate before posting.`, 409);
  return { w, type, lines };
}

/** What would be sent, without sending anything. */
export async function preview(id) {
  const { w, type, lines } = await billToSend(id);
  return { kind: type.kind, billNo: w.billNo, party: w.partyName, date: String(new Date(w.createdAt).toLocaleDateString('sv-SE')), lines };
}

async function contactId(type, name) {
  const body = await zoho.get('/contacts', { contact_name: name });
  const found = (body.contacts || []).filter((c) => c.contact_type === type.contactType && String(c.contact_name).trim().toLowerCase() === String(name).trim().toLowerCase());
  if (found.length !== 1) throw new AppError(`Zoho Books has ${found.length ? 'more than one' : 'no'} ${type.contactType} named "${name}".`, 409);
  return found[0].contact_id;
}

async function itemId(name) {
  const [[known]] = await pool.query('SELECT zoho_item_id AS id FROM wms_items WHERE name = ? AND zoho_item_id IS NOT NULL LIMIT 1', [name]);
  if (known) return known.id;
  const body = await zoho.get('/items', { name });
  const found = (body.items || []).filter((i) => String(i.name).trim().toLowerCase() === String(name).trim().toLowerCase());
  if (found.length !== 1) throw new AppError(`Zoho Books has no item named "${name}".`, 409);
  return found[0].item_id;
}

export async function post(id, req) {
  if (!env.zoho.postingEnabled) throw new AppError('Posting to Zoho Books is switched off (ZOHO_POSTING_ENABLED).', 503);
  if (!zoho.isConfigured()) throw new AppError('Zoho Books is not configured.', 503);
  const { w, type, lines } = await billToSend(id);
  const who = req.user.username ?? '';

  const conn = await pool.getConnection();
  const lockName = `zp:${w.id}`;
  try {
    const [[lock]] = await conn.query('SELECT GET_LOCK(?, 0) AS ok', [lockName]);
    if (!Number(lock.ok)) throw new AppError('This bill is being posted right now.', 409);
    const [[before]] = await conn.query('SELECT status FROM wms_zoho_postings WHERE weighment_id = ?', [w.id]);
    if (before?.status === 'posted') throw new AppError('This bill is already in Zoho Books.', 409);
    await conn.query(
      `INSERT INTO wms_zoho_postings (weighment_id, bill_no, kind, status, posted_by) VALUES (?, ?, ?, 'posting', ?)
       ON DUPLICATE KEY UPDATE status = 'posting', message = NULL, posted_by = VALUES(posted_by)`,
      [w.id, w.billNo, type.kind, who]
    );
    try {
      // an earlier try may have reached Zoho and lost the answer
      const found = (await zoho.get(type.path, { [type.search]: w.billNo }))[type.list] || [];
      let zohoId = found.find((x) => String(x[type.search]) === w.billNo)?.[type.idKey];
      if (!zohoId) {
        const lineItems = [];
        for (const l of lines) lineItems.push({ item_id: await itemId(l.name), quantity: l.quantity, rate: l.rate });
        const date = new Date(w.createdAt).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
        const body = {
          [type.partyKey]: await contactId(type, w.partyName), date, line_items: lineItems,
          ...(type.kind === 'bill' ? { bill_number: w.billNo } : { reference_number: w.billNo }),
        };
        zohoId = (await zoho.post(type.path, body))[type.one]?.[type.idKey];
        if (!zohoId) throw new AppError('Zoho Books did not say what it created. Check Books before trying again.', 502);
      }
      await conn.query("UPDATE wms_zoho_postings SET status = 'posted', zoho_id = ? WHERE weighment_id = ?", [String(zohoId), w.id]);
      await recordAudit({ req, module: 'wms', action: 'zoho_posted', summary: `Bill ${w.billNo} posted to Zoho Books as ${type.kind} ${zohoId}`, recordType: 'wms_weighments', recordId: w.id, recordLabel: w.billNo });
      return { billNo: w.billNo, kind: type.kind, zohoId: String(zohoId) };
    } catch (e) {
      await conn.query("UPDATE wms_zoho_postings SET status = 'failed', message = ? WHERE weighment_id = ?", [String(e.message).slice(0, 500), w.id]);
      throw e;
    }
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    conn.release();
  }
}
