/**
 * WMS (warehouse) data access and rules. Uses the same database, users and audit log as Transport.
 *
 * Rules carried over from the WMS prototype:
 *  - Bill numbers are GODOWN/TYPE/FY/NNNNN and restart every 1 April per godown + type.
 *  - Stock comes from this system's own ledger: IN types add (kg - moisture), OUT types subtract kg.
 *  - A transaction is flagged when |weighbridge net - sum of line kg| is over the tolerance.
 *  - Godown and supervisor users only see and write their own godown; Head Office and Admin see all.
 */
import { pool } from '../../config/db.js';
import { ROLES } from '../../config/roles.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

export const TYPES = Object.freeze({
  GP: { label: 'GP - Godown Purchase', dir: 'in', mode: 'purchase' },
  VP: { label: 'VP - Van Purchase', dir: 'in', mode: 'purchase' },
  IP: { label: 'IP - Inter-godown In', dir: 'in', mode: 'purchase' },
  OP: { label: 'OP - Inter-godown Out', dir: 'out', mode: 'sale' },
  IN: { label: 'IN - Sale invoice', dir: 'out', mode: 'sale' },
  DC: { label: 'DC - Delivery Challan', dir: 'out', mode: 'sale' },
});

const ALL_GODOWN_ROLES = [ROLES.HEAD, ROLES.ADMIN];
const RECON_TOLERANCE_KG = 0; // PROVISIONAL, same as the prototype setting
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const pad = (n, l) => String(n).padStart(l, '0');

/** Financial year code: 2627 for Apr 2026 - Mar 2027. */
export function fyCode(d = new Date()) {
  const y = d.getFullYear() % 100;
  return d.getMonth() >= 3 ? pad(y, 2) + pad(y + 1, 2) : pad(y - 1, 2) + pad(y, 2);
}

/** The godown a user is limited to, or null when they may see every godown. */
function scopeOf(user) {
  if (ALL_GODOWN_ROLES.includes(user.role)) return null;
  if (!user.godownId) throw new AppError('Your user is not linked to a godown. Ask the administrator.', 403);
  return user.godownId;
}

/* ---------------------------------------------------------------- reference data */

export async function getMeta(user) {
  const scope = scopeOf(user);
  const [godowns] = await pool.query(
    `SELECT id, name, code, is_provisional AS isProvisional FROM wms_godowns WHERE is_active = 1 ${scope ? 'AND id = ?' : ''} ORDER BY name`,
    scope ? [scope] : []
  );
  const [items] = await pool.query('SELECT code, name, grp AS `group`, kind, bale_code AS baleCode FROM wms_items ORDER BY code');
  const [partners] = await pool.query(
    `SELECT id, name, type, godown_id AS godownId, gst_type AS gstType FROM wms_partners
      WHERE is_active = 1 ${scope ? 'AND (godown_id = ? OR godown_id IS NULL)' : ''} ORDER BY name`,
    scope ? [scope] : []
  );
  const [rates] = await pool.query('SELECT item_code AS itemCode, partner_type AS partnerType, godown_id AS godownId, rate FROM wms_rates');
  return {
    godowns, items, partners, rates,
    types: Object.entries(TYPES).map(([code, t]) => ({ code, label: t.label, direction: t.dir, mode: t.mode })),
    scopedGodownId: scope,
  };
}

function rateFor(rates, itemCode, partnerType, godownId) {
  const hits = rates.filter((r) => r.item_code === itemCode && r.partner_type === partnerType && (r.godown_id === godownId || r.godown_id === null));
  hits.sort((a, b) => (b.godown_id === godownId) - (a.godown_id === godownId));
  return hits.length ? Number(hits[0].rate) : 0;
}

/* ---------------------------------------------------------------- transactions */

async function nextBillNo(conn, godownCode, type) {
  const fy = fyCode();
  await conn.query(
    `INSERT INTO wms_bill_seq (godown_code, txn_type, fy, last_no) VALUES (?, ?, ?, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`,
    [godownCode, type, fy]
  );
  const [[{ n }]] = await conn.query('SELECT LAST_INSERT_ID() AS n');
  return `${godownCode}/${type}/${fy}/${pad(n, 5)}`;
}

function validateTxn(body) {
  const type = String(body.type || '').toUpperCase();
  if (!TYPES[type]) throw new AppError('Choose a valid transaction type.', 400);
  const vehicle = String(body.vehicleNo || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!vehicle) throw new AppError('Vehicle number is required.', 400);
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length === 0) throw new AppError('Add at least one item line.', 400);
  const clean = lines.map((l, i) => {
    const kg = Number(l.kg);
    const moisture = Number(l.moistureKg || 0);
    if (!l.itemCode) throw new AppError(`Line ${i + 1}: choose an item.`, 400);
    if (!(kg > 0)) throw new AppError(`Line ${i + 1}: weight must be more than 0.`, 400);
    if (moisture < 0 || moisture > kg) throw new AppError(`Line ${i + 1}: moisture must be between 0 and the weight.`, 400);
    return { itemCode: String(l.itemCode), kg, moisture, adj: Number(l.rateAdj || 0) };
  });
  const w1 = body.w1Kg === '' || body.w1Kg == null ? null : Number(body.w1Kg);
  const w2 = body.w2Kg === '' || body.w2Kg == null ? null : Number(body.w2Kg);
  if ((w1 != null && !(w1 >= 0)) || (w2 != null && !(w2 >= 0))) throw new AppError('Weighment values must be numbers.', 400);
  return { type, vehicle, lines: clean, w1, w2 };
}

export async function createTxn(req, body) {
  const user = req.user;
  const scope = scopeOf(user);
  const godownId = scope || Number(body.godownId);
  if (!godownId) throw new AppError('Choose a godown.', 400);
  const v = validateTxn(body);
  const info = TYPES[v.type];

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[godown]] = await conn.query('SELECT id, code FROM wms_godowns WHERE id = ? AND is_active = 1', [godownId]);
    if (!godown) throw new AppError('Godown not found.', 404);

    let partner = null;
    if (body.partnerId) {
      [[partner]] = await conn.query('SELECT id, type, godown_id FROM wms_partners WHERE id = ? AND is_active = 1', [Number(body.partnerId)]);
      if (!partner) throw new AppError('Party not found.', 404);
      if (partner.godown_id && partner.godown_id !== godownId) throw new AppError('This party belongs to another godown.', 400);
    }
    const partnerType = info.mode === 'sale' ? 'Customer' : 'Vendor';
    const [rates] = await conn.query('SELECT item_code, partner_type, godown_id, rate FROM wms_rates WHERE partner_type = ?', [partnerType]);

    const [items] = await conn.query('SELECT code, kind FROM wms_items WHERE code IN (?)', [v.lines.map((l) => l.itemCode)]);
    const kinds = Object.fromEntries(items.map((i) => [i.code, i.kind]));
    for (const l of v.lines) {
      if (!kinds[l.itemCode]) throw new AppError(`Item ${l.itemCode} not found.`, 400);
      if (info.dir === 'in' && kinds[l.itemCode] !== 'loose') throw new AppError('Purchases are for loose items only.', 400);
    }

    const billNo = await nextBillNo(conn, godown.code, v.type);
    const [res] = await conn.query(
      `INSERT INTO wms_txns (bill_no, txn_type, direction, godown_id, vehicle_no, partner_id, so_no, eway_no, w1_kg, w2_kg, status, remarks, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?, 'Finished', ?, ?)`,
      [billNo, v.type, info.dir, godownId, v.vehicle, partner?.id ?? null, body.soNo || null, body.ewayNo || null, v.w1, v.w2, body.remarks || null, user.id]
    );
    for (const l of v.lines) {
      const rate = rateFor(rates, l.itemCode, partnerType, godownId);
      await conn.query(
        'INSERT INTO wms_txn_lines (txn_id, item_code, kg, moisture_kg, rate, rate_adj, final_rate) VALUES (?,?,?,?,?,?,?)',
        [res.insertId, l.itemCode, l.kg, l.moisture, rate, l.adj, round2(rate + l.adj)]
      );
    }
    await recordAudit({ req, conn, module: 'wms', action: 'created', summary: `Created ${billNo}`, recordType: 'wms_txns', recordId: res.insertId, recordLabel: billNo, newValues: { type: v.type, vehicle: v.vehicle, lines: v.lines.length } });
    await conn.commit();
    return getTxn(user, res.insertId);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

const TXN_SELECT = `
  SELECT t.id, t.bill_no AS billNo, t.txn_type AS type, t.direction, t.godown_id AS godownId, g.name AS godown, t.vehicle_no AS vehicleNo,
         t.partner_id AS partnerId, p.name AS party, t.so_no AS soNo, t.eway_no AS ewayNo, t.w1_kg AS w1Kg, t.w2_kg AS w2Kg,
         t.status, t.remarks, t.created_at AS createdAt, u.name AS createdBy,
         (SELECT COALESCE(SUM(l.kg),0) FROM wms_txn_lines l WHERE l.txn_id = t.id) AS totalKg,
         (SELECT COALESCE(SUM(GREATEST(l.kg - l.moisture_kg,0) * l.final_rate),0) FROM wms_txn_lines l WHERE l.txn_id = t.id) AS amount
    FROM wms_txns t
    JOIN wms_godowns g ON g.id = t.godown_id
    JOIN users u ON u.id = t.created_by
    LEFT JOIN wms_partners p ON p.id = t.partner_id`;

function withRecon(row) {
  const net = row.w1Kg != null && row.w2Kg != null ? Math.abs(Number(row.w1Kg) - Number(row.w2Kg)) : null;
  const diff = net == null ? null : round2(net - Number(row.totalKg));
  return { ...row, totalKg: Number(row.totalKg), amount: round2(row.amount), netKg: net, diffKg: diff, flagged: diff != null && Math.abs(diff) > RECON_TOLERANCE_KG };
}

export async function listTxns(user, q = {}) {
  const scope = scopeOf(user);
  const where = [];
  const args = [];
  if (scope) { where.push('t.godown_id = ?'); args.push(scope); } else if (q.godownId) { where.push('t.godown_id = ?'); args.push(Number(q.godownId)); }
  if (q.type && TYPES[q.type]) { where.push('t.txn_type = ?'); args.push(q.type); }
  if (q.status) { where.push('t.status = ?'); args.push(q.status); }
  if (q.from) { where.push('t.created_at >= ?'); args.push(new Date(q.from)); }
  if (q.to) { where.push('t.created_at < ?'); args.push(new Date(q.to)); }
  if (q.q) { where.push('(t.bill_no LIKE ? OR t.vehicle_no LIKE ? OR p.name LIKE ?)'); args.push(...Array(3).fill(`%${q.q}%`)); }
  const [rows] = await pool.query(`${TXN_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.id DESC LIMIT 200`, args);
  const result = rows.map(withRecon);
  return q.flagged === '1' ? result.filter((r) => r.flagged) : result;
}

export async function getTxn(user, id) {
  const scope = scopeOf(user);
  const [rows] = await pool.query(`${TXN_SELECT} WHERE t.id = ?`, [Number(id)]);
  if (!rows[0] || (scope && rows[0].godownId !== scope)) throw new AppError('Transaction not found.', 404);
  const [lines] = await pool.query(
    `SELECT l.id, l.item_code AS itemCode, i.name AS itemName, l.kg, l.moisture_kg AS moistureKg, l.rate, l.rate_adj AS rateAdj, l.final_rate AS finalRate,
            GREATEST(l.kg - l.moisture_kg,0) * l.final_rate AS amount
       FROM wms_txn_lines l JOIN wms_items i ON i.code = l.item_code WHERE l.txn_id = ? ORDER BY l.id`, [rows[0].id]);
  return { ...withRecon(rows[0]), lines };
}

export async function setStatus(req, id, status) {
  const txn = await getTxn(req.user, id);
  if (txn.status === 'Cancelled') throw new AppError('A cancelled transaction cannot be changed.', 400);
  if (status === 'Confirmed' && txn.status !== 'Finished') throw new AppError('Only a finished transaction can be confirmed.', 400);
  if (status === 'Confirmed' && txn.flagged && ![ROLES.HEAD, ROLES.ADMIN].includes(req.user.role)) {
    throw new AppError('This transaction has a weight difference. Head Office must confirm it.', 403);
  }
  await pool.query(
    'UPDATE wms_txns SET status = ?, confirmed_by = ?, confirmed_at = ? WHERE id = ?',
    [status, status === 'Confirmed' ? req.user.id : null, status === 'Confirmed' ? new Date() : null, txn.id]
  );
  await recordAudit({ req, module: 'wms', action: status.toLowerCase(), summary: `${status} ${txn.billNo}`, recordType: 'wms_txns', recordId: txn.id, recordLabel: txn.billNo, oldValues: { status: txn.status }, newValues: { status } });
  return getTxn(req.user, id);
}

/* ---------------------------------------------------------------- stock and reports */

export async function stock(user, godownId) {
  const scope = scopeOf(user);
  const gid = scope || (godownId ? Number(godownId) : null);
  const [rows] = await pool.query(
    `SELECT g.id AS godownId, g.name AS godown, i.code, i.name, i.kind,
            SUM(CASE WHEN t.direction = 'in' THEN l.kg - l.moisture_kg ELSE -l.kg END) AS kg
       FROM wms_txn_lines l
       JOIN wms_txns t ON t.id = l.txn_id AND t.status IN ('Finished','Confirmed')
       JOIN wms_godowns g ON g.id = t.godown_id
       JOIN wms_items i ON i.code = l.item_code
      ${gid ? 'WHERE t.godown_id = ?' : ''}
      GROUP BY g.id, g.name, i.code, i.name, i.kind
      ORDER BY g.name, i.code`, gid ? [gid] : []);
  return rows.map((r) => ({ ...r, kg: round2(r.kg) })).filter((r) => r.kg !== 0);
}

/** Day-wise and godown-wise totals for the report screen. */
export async function summary(user, { from, to, godownId } = {}) {
  const scope = scopeOf(user);
  const where = ["t.status IN ('Finished','Confirmed')"];
  const args = [];
  const gid = scope || (godownId ? Number(godownId) : null);
  if (gid) { where.push('t.godown_id = ?'); args.push(gid); }
  if (from) { where.push('t.created_at >= ?'); args.push(new Date(from)); }
  if (to) { where.push('t.created_at < ?'); args.push(new Date(to)); }
  const [byGodown] = await pool.query(
    `SELECT g.name AS godown, t.txn_type AS type, COUNT(DISTINCT t.id) AS txns,
            COALESCE(SUM(l.kg),0) AS kg, COALESCE(SUM(GREATEST(l.kg - l.moisture_kg,0) * l.final_rate),0) AS amount
       FROM wms_txns t JOIN wms_godowns g ON g.id = t.godown_id LEFT JOIN wms_txn_lines l ON l.txn_id = t.id
      WHERE ${where.join(' AND ')} GROUP BY g.name, t.txn_type ORDER BY g.name, t.txn_type`, args);
  const [byDay] = await pool.query(
    `SELECT DATE(t.created_at) AS day, t.direction, COALESCE(SUM(l.kg),0) AS kg
       FROM wms_txns t LEFT JOIN wms_txn_lines l ON l.txn_id = t.id
      WHERE ${where.join(' AND ')} GROUP BY DATE(t.created_at), t.direction ORDER BY day DESC LIMIT 60`, args);
  const num = (r) => ({ ...r, kg: round2(r.kg), ...(r.amount != null ? { amount: round2(r.amount), txns: Number(r.txns) } : {}) });
  return { byGodown: byGodown.map(num), byDay: byDay.map(num) };
}
