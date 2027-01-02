/**
 * Auth business logic: checking credentials, issuing JWTs, loading the signed-in user.
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { comparePassword } from '../../utils/passwordPool.js';
import { encrypt } from '../../utils/secretBox.js';

// Same message for "unknown user" and "wrong password" so usernames can't be guessed.
const INVALID_CREDENTIALS = 'Username or password is wrong.';

// Compared against when the username doesn't exist, so both paths take similar time.
const DUMMY_HASH = bcrypt.hashSync('claritas-dummy-password', 10);

const USER_COLUMNS = `
  u.id, u.name, u.username, u.email, u.is_active, u.last_login_at, u.token_version AS tv, r.code AS role
`;

/** Shape returned to the client - never includes password_hash. */
function toPublicUser(row) {
  return { id: row.id, name: row.name, username: row.username, role: row.role, locationId: row.locationId ?? null, tv: row.tv ?? 0 };
}

/** Users made in WMS Trans > User Master sign in too: they work at one location with the entry-only (godown) role. */
function fromWmsUser(row) {
  return { id: `w${row.id}`, name: row.user_name, username: row.user_name.toLowerCase(), role: 'godown', locationId: row.location_id, tv: row.token_version ?? 0 };
}

function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role, username: user.username, tv: user.tv ?? 0 }, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
  });
}

export async function login(username, password) {
  // Usernames are stored in lower case; the column collation is case-insensitive too.
  const normalized = username.trim().toLowerCase();

  const [rows] = await pool.query(
    `SELECT ${USER_COLUMNS}, u.password_hash
       FROM users u
       JOIN roles r ON r.id = u.role_id
      WHERE u.username = ?
      LIMIT 1`,
    [normalized]
  );
  const row = rows[0];

  // Checked on a worker thread so many sign-ins at once don't block the API (utils/passwordPool.js).
  const passwordOk = await comparePassword(password, row ? row.password_hash : DUMMY_HASH);
  if (row && passwordOk) {
    // Checked only after the password is correct, so this doesn't reveal which accounts exist.
    if (!row.is_active) {
      throw new AppError('Your account is inactive. Contact an administrator.', 403);
    }
    await pool.query('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [row.id]);
    const user = toPublicUser(row);
    return { token: signToken(user), user };
  }

  // Not a main account: try the people created in User Master (one name can exist at several locations).
  const [wms] = await pool.query('SELECT id, user_name, location_id, status, password_hash, token_version FROM wms_users WHERE user_name = ? ORDER BY id', [normalized]);
  let inactive = false;
  for (const w of wms) {
    if (!(await comparePassword(password, w.password_hash))) continue;
    if (w.status !== 'Active') { inactive = true; continue; }
    const user = fromWmsUser(w);
    return { token: signToken(user), user };
  }
  if (inactive) throw new AppError('Your account is inactive. Contact an administrator.', 403);
  throw new AppError(INVALID_CREDENTIALS, 401);
}

const PASSWORD_RULE = 'Use 8 to 72 characters with a letter and a digit.';
export const isStrongPassword = (p) => typeof p === 'string' && p.length >= 8 && Buffer.byteLength(p) <= 72 && /[A-Za-z]/.test(p) && /\d/.test(p);

/** Cancels every token issued so far for this user (sign out everywhere). */
export async function revokeTokens(userId) {
  const table = String(userId).startsWith('w') ? 'wms_users' : 'users';
  await pool.query(`UPDATE ${table} SET token_version = token_version + 1 WHERE id = ?`, [Number(String(userId).replace(/^w/, ''))]);
}

export async function changePassword(userId, current, next) {
  if (typeof current !== 'string' || !current) throw new AppError('Enter your current password.', 400);
  if (!isStrongPassword(next)) throw new AppError(PASSWORD_RULE, 400);
  if (next === current) throw new AppError('Choose a password different from the current one.', 400);
  const isWms = String(userId).startsWith('w');
  const id = Number(String(userId).replace(/^w/, ''));
  const [[row]] = isWms
    ? await pool.query('SELECT password_hash FROM wms_users WHERE id = ?', [id])
    : await pool.query('SELECT password_hash FROM users WHERE id = ?', [id]);
  if (!row || !(await comparePassword(current, row.password_hash))) throw new AppError('Your current password is wrong.', 400);
  const hash = await bcrypt.hash(next, 10);
  if (isWms) await pool.query('UPDATE wms_users SET password_hash = ?, password_enc = ?, token_version = token_version + 1 WHERE id = ?', [hash, encrypt(next), id]);
  else await pool.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, id]);
}

export async function getUserById(id) {
  if (String(id).startsWith('w')) {
    const [[w]] = await pool.query('SELECT id, user_name, location_id, status, token_version FROM wms_users WHERE id = ?', [Number(String(id).slice(1))]);
    if (!w || w.status !== 'Active') throw new AppError('Your session is not valid. Sign in again.', 401);
    return fromWmsUser(w);
  }
  const [rows] = await pool.query(
    `SELECT ${USER_COLUMNS}
       FROM users u
       JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
      LIMIT 1`,
    [id]
  );
  const row = rows[0];

  // A deleted or deactivated user must not keep using an old token.
  if (!row || !row.is_active) {
    throw new AppError('Your session is not valid. Sign in again.', 401);
  }

  return toPublicUser(row);
}

/** The stored username when an account by that name exists (for the failed sign-in log), else null. */
export async function knownUsername(username) {
  const normalized = String(username || '').trim().toLowerCase().slice(0, 150);
  if (!normalized) return null;
  const [[row]] = await pool.query('SELECT username FROM users WHERE username = ? LIMIT 1', [normalized]);
  return row ? row.username : null;
}
