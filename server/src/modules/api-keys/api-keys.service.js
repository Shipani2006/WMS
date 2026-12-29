/** API keys for other applications. A key can only read; it is stored as a hash and can be revoked. */
import crypto from 'node:crypto';
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { number, optId, str } from '../../utils/validate.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const PREFIX = 'clr_';
const hash = (key) => crypto.createHash('sha256').update(key).digest('hex');
const utc = (column) => `DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%sZ')`;

export async function listKeys() {
  const [rows] = await pool.query(
    `SELECT k.id, k.name, k.key_prefix AS keyPrefix, COALESCE(l.name, 'All locations') AS location, k.created_by AS createdBy,
            DATE_FORMAT(CONVERT_TZ(k.created_at, @@session.time_zone, '+00:00'), '%Y-%m-%dT%H:%i:%sZ') AS createdAt,
            ${utc('k.expires_at')} AS expiresAt, ${utc('k.last_used_at')} AS lastUsedAt, ${utc('k.revoked_at')} AS revokedAt,
            CASE WHEN k.revoked_at IS NOT NULL THEN 'Revoked' WHEN k.expires_at <= UTC_TIMESTAMP() THEN 'Expired' ELSE 'Active' END AS status
       FROM wms_api_keys k LEFT JOIN wms_locations l ON l.id = k.location_id ORDER BY k.id DESC`);
  return rows;
}

/** The returned `key` is the only time it can be read. */
export async function createKey(body = {}, req) {
  const name = str(body.name, 80, 'Application name', { required: true });
  const locationId = optId(body.locationId) || null;
  if (locationId) {
    const [[found]] = await pool.query('SELECT id FROM wms_locations WHERE id = ?', [locationId]);
    if (!found) throw new AppError('Location was not found.', 400);
  }
  // 0 or empty: the key does not expire
  const days = body.expiresInDays ? number(body.expiresInDays, 'Expiry (days)', { min: 0, max: 3650, integer: true }) : 0;
  const key = PREFIX + crypto.randomBytes(32).toString('base64url');
  const [result] = await pool.query(
    `INSERT INTO wms_api_keys (name, key_hash, key_prefix, location_id, created_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ${days ? 'DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)' : 'NULL'})`,
    [name, hash(key), key.slice(0, 10), locationId, req.user.username, ...(days ? [days] : [])]);
  await recordAudit({ req, module: 'api_keys', action: 'created', summary: `API key created for ${name}`, recordType: 'api_key', recordId: result.insertId, recordLabel: name });
  return { id: result.insertId, name, key };
}

export async function revokeKey(id, req) {
  const [[row]] = await pool.query('SELECT name FROM wms_api_keys WHERE id = ? AND revoked_at IS NULL', [id]);
  if (!row) throw new AppError('Record not found.', 404);
  await pool.query('UPDATE wms_api_keys SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [id]);
  await recordAudit({ req, module: 'api_keys', action: 'revoked', summary: `API key of ${row.name} revoked`, recordType: 'api_key', recordId: id, recordLabel: row.name });
}

/** The key's row when it may be used now, else null. Read on every request, so revoking acts at once. */
export async function findActiveKey(key) {
  if (typeof key !== 'string' || !key.startsWith(PREFIX) || key.length > 100) return null;
  const [[row]] = await pool.query(
    `SELECT id, name, location_id AS locationId FROM wms_api_keys
      WHERE key_hash = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())`, [hash(key)]);
  if (!row) return null;
  await pool.query('UPDATE wms_api_keys SET last_used_at = UTC_TIMESTAMP() WHERE id = ? AND (last_used_at IS NULL OR last_used_at < UTC_TIMESTAMP() - INTERVAL 1 MINUTE)', [row.id]);
  return row;
}
