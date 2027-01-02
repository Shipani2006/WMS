/**
 * Authentication and authorization middleware.
 *
 *   router.get('/', authenticate, authorize(ROLES.ADMIN), handler);
 *   router.get('/', authenticate, authorize(ROLES.ADMIN, ROLES.HEAD), handler);
 */
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

// The user's current state is read from the database (not only the token), so a deactivated
// user or a changed role takes effect within this many milliseconds instead of at token expiry.
const USER_CACHE_MS = 15_000;
const userCache = new Map(); // id -> { at, user | null }

async function loadUser(id) {
  const hit = userCache.get(id);
  if (hit && Date.now() - hit.at < USER_CACHE_MS) return hit.user;
  let user = null;
  if (String(id).startsWith('w')) {
    // a person created in User Master: entry-only role, fixed location
    const [rows] = await pool.query('SELECT id, user_name, location_id, status, token_version AS tv FROM wms_users WHERE id = ? LIMIT 1', [Number(String(id).slice(1))]);
    const row = rows[0];
    user = row && row.status === 'Active' ? { id: `w${row.id}`, role: 'godown', username: row.user_name.toLowerCase(), locationId: row.location_id, tv: row.tv } : null;
  } else {
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.is_active, u.token_version AS tv, r.code AS role
         FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.id = ? LIMIT 1`,
      [Number(id)]
    );
    const row = rows[0];
    user = row && row.is_active ? { id: row.id, role: row.role, username: row.username, locationId: null, tv: row.tv } : null;
  }
  userCache.set(id, { at: Date.now(), user });
  if (userCache.size > 5000) userCache.clear();
  return user;
}

/** Forget a user right away (after sign out / password change) instead of waiting for the cache to expire. */
export function forgetUser(id) { userCache.delete(String(id)); userCache.delete(Number(id)); }

/** Requires a valid "Authorization: Bearer <token>" header and sets req.user. */
export async function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(new AppError('Sign in to continue.', 401));
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwt.secret);
  } catch (error) {
    const message =
      error.name === 'TokenExpiredError'
        ? 'Your session has expired. Sign in again.'
        : 'Your session is not valid. Sign in again.';
    return next(new AppError(message, 401));
  }

  try {
    const sub = String(payload.sub);
    const user = await loadUser(sub.startsWith('w') ? sub : Number(sub));
    if (!user) return next(new AppError('Your session is not valid. Sign in again.', 401));
    // a token issued before the last sign out / password change is no longer accepted
    if ((payload.tv ?? 0) !== user.tv) return next(new AppError('Your session has ended. Sign in again.', 401));
    req.user = { id: user.id, dbId: typeof user.id === 'number' ? user.id : null, role: user.role, username: user.username, locationId: user.locationId, scopeLocation: user.role === 'godown' && user.locationId ? user.locationId : 0 }; // role comes from the database, not the token
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Allows the request only if req.user.role is one of the given roles. */
export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Sign in to continue.', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError("You don't have access to this.", 403));
    }
    return next();
  };
}
