/**
 * Photos of the vehicle at the weighbridge.
 *
 * The cameras sit on the godown network, which this server often cannot reach,
 * so it asks the weighbridge agent for each still (tools/weighbridge-agent).
 *
 * Timing: the shots are taken when the weight is read, which is before the bill
 * exists. They are written with weighment_id NULL and grouped by capture_token;
 * Finish attaches them. A token belongs to one entry session on one screen.
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { agentGet } from './agent-hub.service.js';

/** Where the files live. One folder per day keeps any single directory small. */
const ROOT = env.weighbridge.photoDir;
const dayFolder = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const newCaptureToken = () => createHash('md5').update(randomUUID()).digest('hex');

// whose entry a token is: from its weight readings, or remembered from its first photo (one server process)
const starters = new Map();
export async function assertOwnPhotos(token, user) {
  if (!user?.id) return; // another application, with a key of its own
  const [[read]] = await pool.query('SELECT user_id AS userId FROM wms_weight_readings WHERE token = ? ORDER BY id LIMIT 1', [token]);
  const owner = read?.userId ?? starters.get(token);
  if (owner !== undefined && String(owner) !== String(user.id)) throw new AppError('Photo not found.', 404);
}
export function rememberStarter(token, user) {
  if (starters.size > 5000) starters.clear();
  if (!starters.has(token)) starters.set(token, String(user.id));
}

/**
 * Take one still from every camera on a bridge. Never throws: a camera that is
 * down must not stop a lorry being weighed, so failures come back as reasons.
 */
export async function captureLeg({ target, bridge, leg, token }) {
  if (!target) return { taken: [], failed: [], reason: 'no agent is configured for this bridge' };

  let count = 0;
  try {
    const res = await agentGet(target, '/cameras', env.weighbridge.timeoutMs);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    count = Number(JSON.parse(res.buffer.toString('utf8'))?.count) || 0;
  } catch (e) {
    return { taken: [], failed: [], reason: `the agent did not answer (${e.message})` };
  }
  if (count === 0) return { taken: [], failed: [], reason: 'no cameras are configured on the agent' };

  const folder = path.join(ROOT, dayFolder());
  await fs.mkdir(folder, { recursive: true });

  const shots = await Promise.all(
    Array.from({ length: count }, (_, i) => i + 1).map((n) => grabOne({ target, bridge, leg, token, n, folder }))
  );
  return {
    taken: shots.filter((s) => s.ok).map((s) => ({ camera: s.camera, url: s.url })),
    failed: shots.filter((s) => !s.ok).map((s) => ({ camera: s.camera, error: s.error })),
    reason: '',
  };
}

async function grabOne({ target, bridge, leg, token, n, folder }) {
  try {
    const buf = await snapshot(target, n);

    const name = `${token}-${leg.toLowerCase()}-${n}-cam.jpg`;
    const rel = path.join(dayFolder(), name);
    await fs.writeFile(path.join(folder, name), buf);

    // A retake of the same camera on the same leg replaces the earlier shot.
    await pool.query(
      `INSERT INTO wms_weighment_photos (capture_token, leg, camera, bridge, file_path, bytes, taken_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE file_path = VALUES(file_path), bytes = VALUES(bytes), taken_at = VALUES(taken_at)`,
      [token, leg, n, bridge, rel.replace(/\\/g, '/'), buf.length]
    );
    return { ok: true, camera: n, url: `/wms/weighbridge/photo/${token}/${leg}/${n}` };
  } catch (e) {
    return { ok: false, camera: n, error: readable(e) };
  }
}

/** Words an operator can act on, instead of the runtime's own wording. */
function readable(e) {
  if (e?.name === 'TimeoutError' || /abort/i.test(e?.message || '')) return 'did not respond in time';
  if (/fetch failed/i.test(e?.message || '')) return 'could not be reached';
  if (/HTTP 401|HTTP 403/.test(e?.message || '')) return 'refused the login';
  if (/HTTP 404/.test(e?.message || '')) return 'has no snapshot at that address';
  return e?.message || 'failed';
}

/** One picture from camera n of an agent. The agent's own reason is kept when it has one. */
async function snapshot(target, n) {
  const res = await agentGet(target, `/snapshot/${n}`, env.weighbridge.snapshotTimeoutMs);
  if (res.status !== 200) {
    let why = `HTTP ${res.status}`;
    try { why = JSON.parse(res.buffer.toString('utf8')).error || why; } catch { /* the status is all there is */ }
    throw new Error(why);
  }
  if (!res.buffer.length) throw new Error('empty image');
  return Object.assign(res.buffer, { contentType: res.type || 'image/jpeg' });
}

/**
 * A live frame, straight through from the camera. Nothing is written: this is
 * what the operator watches before weighing, so the lorry can be seen to be in
 * frame. The stored photo is still the one taken at Get Weight.
 */
export async function liveFrame(target, camera) {
  if (!target) throw new AppError('No camera is connected for this weighbridge.', 503);
  const n = Number(camera);
  if (!Number.isInteger(n) || n < 1 || n > 8) throw new AppError('Unknown camera position.', 400);
  try {
    return await snapshot(target, n);
  } catch (e) {
    throw new AppError(`Camera ${n} ${readable(e)}.`, 503);
  }
}

/** How many cameras this bridge has, so the screen knows what to show. */
export async function cameraCount(target) {
  if (!target) return 0;
  try {
    const res = await agentGet(target, '/cameras', env.weighbridge.timeoutMs);
    if (res.status !== 200) return 0;
    return Number(JSON.parse(res.buffer.toString('utf8'))?.count) || 0;
  } catch {
    return 0;
  }
}

/** Finish calls this: the shots of this entry become the bill's shots. */
export async function attachToWeighment(token, weighmentId, conn = pool) {
  if (!token) return 0;
  const [r] = await conn.query(
    'UPDATE wms_weighment_photos SET weighment_id = ? WHERE capture_token = ? AND weighment_id IS NULL',
    [weighmentId, token]
  );
  return r.affectedRows;
}

/**
 * The photos of one bill, for the screen and for the printed sorting bill.
 *
 * With `inline`, each photo carries its bytes as a data URL. Printing needs
 * that: the print dialog opens a moment after the page is built, far too soon
 * for an image still being fetched, and a half-loaded photo prints as a blank
 * box on a bill that is meant to be evidence.
 */
export async function photosOfWeighment(weighmentId, { inline = false } = {}) {
  const [rows] = await pool.query(
    `SELECT leg, camera, capture_token AS token, taken_at AS takenAt, file_path AS filePath
       FROM wms_weighment_photos WHERE weighment_id = ? ORDER BY leg ASC, camera`,
    // leg ASC, not DESC: an ENUM sorts by its declared order, not alphabetically,
    // so ASC is Load then Empty - the order the printed sorting bill expects.
    [weighmentId]
  );
  const out = [];
  for (const r of rows) {
    const photo = { leg: r.leg, camera: r.camera, token: r.token, takenAt: r.takenAt, url: `/wms/weighbridge/photo/${r.token}/${r.leg}/${r.camera}` };
    if (inline) {
      try {
        const buf = await readPhoto(r.token, r.leg, r.camera);
        photo.dataUrl = `data:${buf.contentType};base64,${buf.toString('base64')}`;
      } catch {
        // a missing file must not fail the whole print; the band prints empty
      }
    }
    out.push(photo);
  }
  return out;
}

/** The bill these shots are saved on, or '' while the entry is still open on the screen. */
export async function billNoOfToken(token) {
  const [[row]] = await pool.query(
    'SELECT w.bill_no AS billNo FROM wms_weighment_photos p JOIN wms_weighments w ON w.id = p.weighment_id WHERE p.capture_token = ? LIMIT 1',
    [token]
  );
  return row?.billNo || '';
}

/** Read one file back. The path is rebuilt from the row, never from the URL. */
export async function readPhoto(token, leg, camera) {
  const [[row]] = await pool.query(
    'SELECT file_path AS filePath FROM wms_weighment_photos WHERE capture_token = ? AND leg = ? AND camera = ? LIMIT 1',
    [token, leg, Number(camera)]
  );
  if (!row) throw new AppError('Photo not found.', 404);
  const full = path.resolve(ROOT, row.filePath);
  // the row is ours, but resolve() still gets checked: never serve outside ROOT
  if (!full.startsWith(path.resolve(ROOT) + path.sep)) throw new AppError('Photo not found.', 404);
  try {
    const buf = await fs.readFile(full);
    return Object.assign(buf, { contentType: full.endsWith('.png') ? 'image/png' : 'image/jpeg' });
  } catch {
    throw new AppError('That photo is no longer on disk.', 404);
  }
}

/** The kinds of picture we accept, recognised by their first bytes, not by the
 *  name or the header the browser claims. */
const KINDS = [
  { ext: 'jpg', mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  { ext: 'png', mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
];
const MAX_BYTES = 10 * 1024 * 1024;

/** Whether these shots already belong to a saved bill, and so must not be replaced. */
export async function isAttached(token) {
  const [rows] = await pool.query('SELECT 1 FROM wms_weighment_photos WHERE capture_token = ? AND weighment_id IS NOT NULL LIMIT 1', [token]);
  return rows.length > 0;
}

/**
 * A photo chosen by hand on the weighbridge screen: a phone picture, or a
 * still kept when a camera was down. It is stored exactly like a captured one,
 * so the bill, the print and the sweep treat the two alike.
 */
export async function savePhotoUpload({ token, leg, camera, buffer, bridge = '' }) {
  if (!/^[a-f0-9]{32}$/i.test(String(token || ''))) throw new AppError('Bad photo reference.', 400);
  if (!['Load', 'Empty'].includes(leg)) throw new AppError('A photo belongs to the Load or the Empty weighing.', 400);
  const cam = Number(camera);
  if (!Number.isInteger(cam) || cam < 1 || cam > 8) throw new AppError('Unknown camera position.', 400);
  if (!buffer?.length) throw new AppError('No picture was sent.', 400);
  if (buffer.length > MAX_BYTES) throw new AppError('That picture is larger than 10 MB. Please use a smaller one.', 413);

  const kind = KINDS.find((k) => k.magic.every((b, i) => buffer[i] === b));
  if (!kind) throw new AppError('That file is not a JPEG or PNG picture.', 415);

  if (await isAttached(token)) throw new AppError('That bill is already saved; its photos cannot be changed.', 409);

  const folder = path.join(ROOT, dayFolder());
  await fs.mkdir(folder, { recursive: true });
  const name = `${token}-${leg.toLowerCase()}-${cam}.${kind.ext}`;
  const rel = path.join(dayFolder(), name).replace(/\\/g, '/');
  // An upload replaces an earlier upload in that slot, never what a camera took.
  const [[old]] = await pool.query(
    'SELECT file_path AS filePath FROM wms_weighment_photos WHERE capture_token = ? AND leg = ? AND camera = ?',
    [token, leg, cam]
  );
  if (old?.filePath?.endsWith('-cam.jpg')) throw new AppError('The camera already took this picture; it cannot be replaced by another.', 409);
  await fs.writeFile(path.join(folder, name), buffer);
  await pool.query(
    `INSERT INTO wms_weighment_photos (capture_token, leg, camera, bridge, file_path, bytes, taken_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE file_path = VALUES(file_path), bytes = VALUES(bytes), taken_at = VALUES(taken_at)`,
    [token, leg, cam, bridge, rel, buffer.length]
  );
  if (old?.filePath && old.filePath !== rel) {
    await fs.rm(path.resolve(ROOT, old.filePath), { force: true });
  }
  return { leg, camera: cam, bytes: buffer.length, url: `/wms/weighbridge/photo/${token}/${leg}/${cam}` };
}

/**
 * Shots whose entry was abandoned: never attached to a bill and older than the
 * keep window. Returns how many were removed.
 */
export async function sweepOrphans(olderThanHours = 24) {
  const [rows] = await pool.query(
    'SELECT id, file_path AS filePath FROM wms_weighment_photos WHERE weighment_id IS NULL AND taken_at < (NOW() - INTERVAL ? HOUR)',
    [Number(olderThanHours)]
  );
  for (const r of rows) {
    await fs.rm(path.resolve(ROOT, r.filePath), { force: true });
  }
  if (rows.length) {
    await pool.query('DELETE FROM wms_weighment_photos WHERE id IN (?)', [rows.map((r) => r.id)]);
  }
  return rows.length;
}
