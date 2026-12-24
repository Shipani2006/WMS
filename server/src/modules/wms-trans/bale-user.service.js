/** WMS Trans > Masters > Bale User Mapping: bale users per location (table wms_bale_users). */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { withKeyLock } from '../../utils/keyedLock.js';

const SELECT = `
  SELECT b.id, b.user_no AS userNo, b.user_name AS userName, b.location_id AS locationId, l.name AS locationName
    FROM wms_bale_users b JOIN wms_locations l ON l.id = b.location_id`;

const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase() : '');
// a name needs a letter or digit and no < >
const badName = (v) => /[<>]/.test(v) || !/[A-Z0-9]/i.test(v);
const check = (errors) => { if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 400, { errors }); };

export async function listBaleUsers(locationId) {
  // a godown user sees only the bale users of their own location
  const loc = Number(locationId) || 0;
  const [rows] = await pool.query(`${SELECT} ${loc ? 'WHERE b.location_id = ?' : ''} ORDER BY b.id`, loc ? [loc] : []);
  return rows;
}

async function get(id) {
  const [[row]] = await pool.query(`${SELECT} WHERE b.id = ?`, [Number(id)]);
  if (!row) throw new AppError('Bale user not found.', 404);
  return row;
}

async function validate(body) {
  const errors = {};
  const userName = clean(body.userName);
  if (!userName) errors.userName = 'User name is required';
  else if (userName.length > 80) errors.userName = 'Keep it under 80 characters';
  else if (badName(userName)) errors.userName = 'Use letters and digits; < and > are not allowed';
  const [[loc]] = await pool.query('SELECT id FROM wms_locations WHERE id = ?', [Number(body.locationId) || 0]);
  if (!loc) errors.locationId = 'Choose a location';
  check(errors);
  return { userName, locationId: loc.id };
}

/** The next User ID at a location: 1 more than the highest one there. */
async function nextNo(locationId) {
  const [[r]] = await pool.query('SELECT COALESCE(MAX(user_no), 0) + 1 AS n FROM wms_bale_users WHERE location_id = ?', [locationId]);
  return r.n;
}

const audit = (req, action, summary, b, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_bale_users', recordId: b.id, recordLabel: `${b.userName} (${b.locationName})`, oldValues, newValues });

// one at a time, so two saves cannot be given the same User ID
export const createBaleUser = (req, body) => withKeyLock('bale-user', () => createBaleUserNow(req, body));
export const updateBaleUser = (req, id, body) => withKeyLock('bale-user', () => updateBaleUserNow(req, id, body));

async function createBaleUserNow(req, body) {
  const { userName, locationId } = await validate(body);
  const [res] = await pool.query('INSERT INTO wms_bale_users (user_no, user_name, location_id) VALUES (?,?,?)', [await nextNo(locationId), userName, locationId]);
  const b = await get(res.insertId);
  await audit(req, 'created', `Added bale user ${b.userName} (${b.locationName})`, b, null, { userNo: b.userNo, userName: b.userName, location: b.locationName });
  return b;
}

async function updateBaleUserNow(req, id, body) {
  const before = await get(id);
  const { userName, locationId } = await validate(body);
  // Moving to another location gives the user the next free User ID there.
  const userNo = locationId === before.locationId ? before.userNo : await nextNo(locationId);
  await pool.query('UPDATE wms_bale_users SET user_name = ?, location_id = ?, user_no = ? WHERE id = ?', [userName, locationId, userNo, before.id]);
  const after = await get(id);
  if (before.userName !== after.userName || before.locationId !== after.locationId) {
    await audit(req, 'updated', `Edited bale user ${before.userName} (${before.locationName})`, after,
      { userNo: before.userNo, userName: before.userName, location: before.locationName }, { userNo: after.userNo, userName: after.userName, location: after.locationName });
  }
  return after;
}

export async function deleteBaleUser(req, id) {
  const before = await get(id);
  await pool.query('DELETE FROM wms_bale_users WHERE id = ?', [before.id]);
  await audit(req, 'deleted', `Deleted bale user ${before.userName} (${before.locationName})`, before, { userNo: before.userNo, userName: before.userName, location: before.locationName }, null);
}
