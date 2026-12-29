/**
 * API-key authentication, for another application of ours calling this one.
 *
 *   router.post('/conversions', apiKey, requireScope('conversions:write'), handler);
 *
 * A person signs in and carries a JWT. A program cannot sign in, so it carries a key:
 *
 *   X-API-Key: wmsk_<40 hex>
 *
 * The key is never stored, only its SHA-256 hash (see migration 219). A client belongs
 * to one location, and every call is pinned to it: req.user is set to a godown-shaped
 * user so resolveLocation() gives that location and no other, exactly as it does for a
 * person created in User Master.
 */
import crypto from 'node:crypto';
import { pool } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

const CACHE_MS = 15_000;            // a revoked key stops working within this long
const WINDOW_MS = 60_000;           // rate limit: per client, per minute
const MAX_CALLS = 240;

const cache = new Map();            // hash -> { at, client | null }

/**
 * Scopes are written the way Zoho writes them - `module.ACTION`, e.g.
 * `weighments.CREATE` - with `module.*` for a whole module and `*` for everything.
 * The first keys were issued as `conversions:read` / `conversions:write`, so those
 * are still understood and mean the same thing; nobody has to be re-issued a key.
 */
export function readScopes(text) {
  return String(text || '').split(',').map((raw) => {
    const s = raw.trim();
    if (!s) return '';
    if (s === '*') return '*';
    const [mod, act = 'READ'] = s.split(/[.:]/);
    const action = act.trim().toUpperCase();
    return `${mod.trim().toLowerCase()}.${action === 'WRITE' ? 'CREATE' : action}`;
  }).filter(Boolean);
}

/** Does this set of scopes allow one of these? `*` and `module.*` both count. */
export function allows(have, needed) {
  return needed.some((want) => {
    const [mod] = want.split('.');
    return have.includes('*') || have.includes(want) || have.includes(`${mod}.*`);
  });
}
const hits = new Map();             // clientId -> { since, n }

export const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

/** A fresh key and its hash. The key is shown once, at minting, and never again. */
export function mintKey() {
  const key = `wmsk_${crypto.randomBytes(20).toString('hex')}`;
  return { key, prefix: key.slice(0, 8), hash: hashKey(key) };
}

async function loadClient(hash) {
  const hit = cache.get(hash);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.client;
  const [rows] = await pool.query(
    'SELECT id, name, location_id AS locationId, scopes, is_active AS active FROM wms_api_clients WHERE key_hash = ? LIMIT 1',
    [hash]
  );
  const row = rows[0];
  const client = row && row.active
    ? { id: row.id, name: row.name, locationId: row.locationId, scopes: readScopes(row.scopes) }
    : null;
  cache.set(hash, { at: Date.now(), client });
  if (cache.size > 1000) cache.clear();
  return client;
}

/** Forget a key at once, after it is revoked, instead of waiting for the cache. */
export function forgetKey(hash) { cache.delete(hash); }

/** Requires a valid X-API-Key and sets req.apiClient and req.user. */
export async function apiKey(req, _res, next) {
  const key = req.get('X-API-Key') || '';
  if (!key) return next(new AppError('Send your key in the X-API-Key header.', 401));

  let client;
  try {
    client = await loadClient(hashKey(key));
  } catch (error) {
    return next(error);
  }
  if (!client) return next(new AppError('That API key is not valid, or it has been turned off.', 401));

  // rate limit, per client
  const now = Date.now();
  const seen = hits.get(client.id);
  if (!seen || now - seen.since > WINDOW_MS) hits.set(client.id, { since: now, n: 1 });
  else if (++seen.n > MAX_CALLS) return next(new AppError(`Too many calls. This key may make ${MAX_CALLS} a minute.`, 429));

  req.apiClient = client;
  // a godown-shaped user, so every service pins the work to this client's location
  // scopeLocation is what every list and report filters on, so the client sees its
  // own godown and nothing else, exactly as a User Master person does
  req.user = {
    id: `api:${client.id}`, role: 'godown', username: client.name,
    locationId: client.locationId, scopeLocation: client.locationId, isApi: true,
  };

  // counting is housekeeping: a failure here must never fail the call
  pool.query('UPDATE wms_api_clients SET calls = calls + 1, last_used_at = UTC_TIMESTAMP() WHERE id = ?', [client.id]).catch(() => {});
  return next();
}

/** Refuses a client whose key was not given one of these scopes. */
export function requireScope(...needed) {
  return (req, _res, next) => {
    if (allows(req.apiClient?.scopes || [], needed)) return next();
    return next(new AppError(`This key does not have the scope ${needed.join(' or ')}.`, 403));
  };
}
