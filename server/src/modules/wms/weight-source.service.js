/**
 * Where a weight came from. Each reading handed to a screen is kept; when the
 * bill is saved every weight on it is compared with the readings of that entry.
 * Only the head-office admin may save a weight that was never read.
 */
import { pool } from '../../config/db.js';
import { ROLES } from '../../config/roles.js';
import { AppError } from '../../utils/AppError.js';

const same = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
const isToken = (t) => /^[a-f0-9]{32}$/i.test(String(t || ''));

export async function recordReading(user, { token, leg = '', station = '', bridge, weight, simulated }) {
  if (!token) return; // a reading nobody can claim later
  await pool.query(
    'INSERT INTO wms_weight_readings (token, user_id, station, bridge, leg, weight, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [token, String(user.id), station, bridge, leg, weight, simulated ? 'simulated' : 'read']
  );
}

/**
 * The source of the gross, the tare and every material weight of a bill about to
 * be saved: 'read', 'simulated', 'typed' or 'api' (another application's bill).
 * Throws 403 when someone other than the admin typed one.
 */
export async function sourceOfWeights(conn, req, { token, net, gross, tare, materialWeight, items }) {
  if (req.apiClient) {
    // signed in with a key the admin issued for weighments; recorded as such, never as a scale reading
    return { gross: net ? null : 'api', tare: net ? null : 'api', items: items.map(() => 'api'), readingIds: [], note: ' [weights sent by another application]' };
  }
  const [rows] = isToken(token)
    ? await conn.query(
      `SELECT id, leg, weight, source FROM wms_weight_readings
        WHERE token = ? AND user_id = ? AND weighment_id IS NULL AND created_at > NOW() - INTERVAL 1 DAY ORDER BY id DESC FOR UPDATE`,
      [token, String(req.user.id)])
    : [[]];
  const used = new Set();
  const match = (weight, leg) => {
    // rows are newest first: a gross or tare is the last reading of its leg, not any earlier one that suits
    const latest = leg === null ? null : rows.find((r) => r.leg === leg);
    const hit = rows.find((r) => !used.has(r.id) && (leg === null || r === latest) && same(r.weight, weight));
    if (hit) used.add(hit.id);
    return hit ? hit.source : 'typed';
  };

  const source = { gross: null, tare: null, items: [] };
  if (!net) {
    source.gross = match(gross, 'Load');
    source.tare = match(tare, 'Empty');
  }
  if (!net && items.length === 1) {
    // one material carries the whole net, so it is as good as the two weighings it comes from
    const both = [source.gross, source.tare];
    source.items = [both.includes('typed') ? 'typed' : both.includes('simulated') ? 'simulated' : 'read'];
  } else {
    source.items = items.map((it) => match(it.materialWeight, null));
    // on a gross bill one material may be what is left after the others were weighed
    if (!net) {
      const unread = source.items.flatMap((s, i) => (s === 'typed' ? [i] : []));
      if (unread.length === 1 && source.gross !== 'typed' && source.tare !== 'typed') {
        const others = items.reduce((sum, it, i) => (i === unread[0] ? sum : sum + Number(it.materialWeight)), 0);
        if (same(items[unread[0]].materialWeight, materialWeight - others)) {
          source.items[unread[0]] = [source.gross, source.tare, ...source.items].includes('simulated') ? 'simulated' : 'read';
        }
      }
    }
  }

  const derived = !net && items.length === 1;
  const typed = [source.gross === 'typed' && 'gross', source.tare === 'typed' && 'tare',
    ...source.items.map((s, i) => !derived && s === 'typed' && `material ${i + 1}`)].filter(Boolean);
  if (typed.length && req.user.role !== ROLES.ADMIN) {
    throw new AppError(`Only the head-office admin may type a weight. The ${typed.join(', ')} weight was not read from the scale: press Get Weight.`, 403);
  }
  const notes = [typed.length && `typed: ${typed.join(', ')}`, [source.gross, source.tare, ...source.items].includes('simulated') && 'TEST weight'].filter(Boolean);
  return { ...source, readingIds: [...used], note: notes.length ? ` [${notes.join('; ')}]` : '' };
}

export async function claimReadings(conn, ids, weighmentId) {
  if (ids.length) await conn.query('UPDATE wms_weight_readings SET weighment_id = ? WHERE id IN (?)', [weighmentId, ids]);
}
