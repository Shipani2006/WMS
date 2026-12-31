/**
 * WMS Trans > Setting > User Master: people who use WMS at each location (tables wms_users, wms_locations).
 * Passwords are kept only as a bcrypt hash; they are never shown again and never written to the audit log.
 */
import bcrypt from 'bcryptjs';
import { pool } from '../../config/db.js';
import { isStrongPassword } from '../auth/auth.service.js';
import { forgetUser } from '../../middleware/auth.js';
import { decrypt, encrypt } from '../../utils/secretBox.js';
import { AppError } from '../../utils/AppError.js';
import { diffValues, recordAudit } from '../audit-logs/audit-logs.service.js';

const PASSWORD_RULE = 'Use 8 to 72 characters with a letter and a digit';
const STATUSES = ['Active', 'Inactive'];

const SELECT = `
  SELECT u.id, u.user_name AS userName, u.location_id AS locationId, l.name AS locationName,
         u.status, u.is_protected AS isProtected, u.password_enc AS passwordEnc
    FROM wms_users u JOIN wms_locations l ON l.id = u.location_id`;

const text = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const check = (errors) => {
  if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 400, { errors });
};

export async function listLocations() {
  const [rows] = await pool.query('SELECT id, name FROM wms_locations ORDER BY name');
  return rows;
}

// Sign-in uses the bcrypt hash. An encrypted copy is kept so that Administrator / Head office can see the
// password on this screen, as in the old software. Neither is ever written to the audit log.
const shape = ({ passwordEnc, isProtected, ...r }) => ({ ...r, isProtected: Boolean(isProtected), password: decrypt(passwordEnc) });

export async function listUsers() {
  const [rows] = await pool.query(`${SELECT} ORDER BY u.id`);
  return rows.map(shape);
}

async function getUser(id) {
  const [rows] = await pool.query(`${SELECT} WHERE u.id = ?`, [Number(id)]);
  if (!rows[0]) throw new AppError('User not found.', 404);
  return shape(rows[0]);
}

async function checkLocation(locationId, errors) {
  const [[row]] = await pool.query('SELECT id FROM wms_locations WHERE id = ?', [Number(locationId) || 0]);
  if (!row) errors.locationId = 'Choose a location';
}

const audit = (req, action, summary, user, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_users', recordId: user.id, recordLabel: `${user.userName} (${user.locationName})`, oldValues, newValues });

const TAKEN = 'Another user with this name already has this password. Choose a different one';
/** Sign-in has no godown box: two users of one name with one password could not be told apart. */
async function passwordTaken(userName, password, exceptId = 0) {
  const [rows] = await pool.query('SELECT password_hash AS hash FROM wms_users WHERE user_name = ? AND id <> ?', [userName.toLowerCase(), exceptId]);
  for (const r of rows) if (await bcrypt.compare(password, r.hash)) return true;
  return false;
}

export async function createUser(req, body) {
  const userName = text(body.userName);
  const password = typeof body.password === 'string' ? body.password : '';
  const status = body.status || 'Active';
  const errors = {};
  if (!userName) errors.userName = 'User name is required';
  else if (userName.length > 60) errors.userName = 'Keep it under 60 characters';
  else if (!/^[A-Za-z0-9._@ -]+$/.test(userName)) errors.userName = 'Use letters, digits and . _ @ - only';
  if (!password) errors.password = 'Password is required';
  else if (!isStrongPassword(password)) errors.password = PASSWORD_RULE;
  if (!STATUSES.includes(status)) errors.status = 'Choose a status';
  if (!errors.userName) {
    // a main account (admin, head ...) signs in first, so a User Master name must not shadow it
    const [[main]] = await pool.query('SELECT 1 AS x FROM users WHERE username = ? LIMIT 1', [userName.toLowerCase()]);
    if (main) errors.userName = 'This name belongs to a main account. Choose another';
  }
  await checkLocation(body.locationId, errors);
  if (!errors.userName && !errors.password && await passwordTaken(userName, password)) errors.password = TAKEN;
  check(errors);

  try {
    const [res] = await pool.query(
      'INSERT INTO wms_users (user_name, location_id, password_hash, password_enc, status) VALUES (?,?,?,?,?)',
      [userName.toLowerCase(), Number(body.locationId), await bcrypt.hash(password, 10), encrypt(password), status]
    );
    const created = await getUser(res.insertId);
    await audit(req, 'created', `Created user ${created.userName} (${created.locationName})`, created, null, { userName: created.userName, location: created.locationName, status: created.status });
    return created;
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError('Check the highlighted fields.', 409, { errors: { userName: 'This user already exists at this location' } });
    throw error;
  }
}

export async function updateUser(req, id, body) {
  const before = await getUser(id);
  const status = body.status || before.status;
  const given = typeof body.password === 'string' ? body.password : '';
  const newPassword = given === before.password ? '' : given; // unchanged or empty = keep the current one
  const errors = {};
  if (!STATUSES.includes(status)) errors.status = 'Choose a status';
  if (newPassword && !isStrongPassword(newPassword)) errors.password = PASSWORD_RULE;
  await checkLocation(body.locationId ?? before.locationId, errors);
  if (newPassword && !errors.password && await passwordTaken(before.userName, newPassword, before.id)) errors.password = TAKEN;
  check(errors);

  const locationId = Number(body.locationId ?? before.locationId);
  try {
    await pool.query('UPDATE wms_users SET location_id = ?, status = ?, token_version = token_version + IF(? = \'Inactive\', 1, 0) WHERE id = ?', [locationId, status, status, before.id]);
    if (newPassword) await pool.query('UPDATE wms_users SET password_hash = ?, password_enc = ?, token_version = token_version + 1 WHERE id = ?', [await bcrypt.hash(newPassword, 10), encrypt(newPassword), before.id]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError('Check the highlighted fields.', 409, { errors: { locationId: 'This user already exists at that location' } });
    throw error;
  }
  forgetUser(`w${before.id}`); // or a sign-in right after this is refused until the cached state expires
  const after = await getUser(id);
  const { oldValues, newValues, changed } = diffValues(before, after, ['locationName', 'status']);
  if (newPassword) { oldValues.password = '(hidden)'; newValues.password = 'changed'; }
  if (changed || newPassword) await audit(req, 'updated', `Edited user ${before.userName} (${before.locationName})`, after, oldValues, newValues);
  return after;
}

export async function deleteUser(req, id) {
  const before = await getUser(id);
  if (before.isProtected) throw new AppError('This account cannot be deleted. Mark it Inactive instead.', 400);
  await pool.query('DELETE FROM wms_users WHERE id = ?', [before.id]);
  await audit(req, 'deleted', `Deleted user ${before.userName} (${before.locationName})`, before, { userName: before.userName, location: before.locationName, status: before.status }, null);
}
