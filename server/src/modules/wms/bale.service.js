/**
 * Bale stickers scanned in the app. The bale terminal prints a 40 character QR;
 * the app only reads it. A bale can be scanned once, and only at its own godown.
 *
 *   1-5 bale number, 6-10 material id, 11-18 weight in kg,
 *   19-25 machine code, 26-35 date, 36-40 time
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { LOCATION_CODES, resolveLocation } from './wms.service.js';

export function parseBaleCode(code) {
  // a hand scanner ends with Enter, and may add spaces around
  const raw = String(code ?? '').replace(/[\r\n\t]/g, '');
  const text = raw.length === 40 ? raw : raw.trim();
  if (text.length !== 40) throw new AppError(`A bale code has 40 characters; this one has ${text.length}. Scan the sticker again.`, 400);
  const at = (from, to) => text.slice(from - 1, to).trim();
  const bale = { baleNo: at(1, 5), materialId: at(6, 10), weight: Number(at(11, 18)), machineCode: at(19, 25).toUpperCase(), qrDate: at(26, 35), qrTime: at(36, 40), raw: text };
  if (!bale.baleNo || !bale.materialId || !bale.machineCode) throw new AppError('That bale code is incomplete.', 400);
  if (!Number.isFinite(bale.weight) || bale.weight <= 0 || bale.weight > 100_000) throw new AppError('The weight in that bale code is not valid.', 400);
  if (!/^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(bale.qrDate) || !/^\d{2}:\d{2}$/.test(bale.qrTime)) throw new AppError('The date or time in that bale code is not valid.', 400);
  const [dd, mm, yyyy] = bale.qrDate.split(/[-/.]/).map(Number);
  const day = new Date(Date.UTC(yyyy, mm - 1, dd));
  const [hh, min] = bale.qrTime.split(':').map(Number);
  if (day.getUTCDate() !== dd || day.getUTCMonth() !== mm - 1 || yyyy < 2000 || yyyy > 2100 || hh > 23 || min > 59) {
    throw new AppError('The date or time in that bale code is not valid.', 400);
  }
  return bale;
}

export async function scanBale({ code, locationId }, req) {
  const bale = parseBaleCode(code);
  const here = await resolveLocation({ locationId }, req);
  const [[machine]] = await pool.query('SELECT location_id AS locationId FROM wms_bale_machines WHERE machine_code = ?', [bale.machineCode]);
  if (!machine) throw new AppError(`Bale machine ${bale.machineCode} is not registered. Ask the admin to add it to its godown.`, 400);
  if (machine.locationId !== here) throw new AppError(`This bale belongs to godown ${LOCATION_CODES[machine.locationId]}, not ${LOCATION_CODES[here]}.`, 409);
  try {
    await pool.query(
      `INSERT INTO wms_bale_scans (location_id, machine_code, bale_no, material_id, weight, qr_date, qr_time, raw, scanned_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [here, bale.machineCode, bale.baleNo, bale.materialId, bale.weight, bale.qrDate, bale.qrTime, bale.raw, req.user.username ?? '']
    );
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError(`Bale ${bale.baleNo} of ${bale.qrDate} ${bale.qrTime} is already scanned.`, 409);
    throw e;
  }
  return bale;
}

export async function listScans({ locationId }, req) {
  const here = await resolveLocation({ locationId }, req);
  const [rows] = await pool.query(
    `SELECT id, bale_no AS baleNo, material_id AS materialId, weight, machine_code AS machineCode,
            qr_date AS qrDate, qr_time AS qrTime, scanned_by AS scannedBy, scanned_at AS scannedAt
       FROM wms_bale_scans WHERE location_id = ? ORDER BY id DESC LIMIT 200`,
    [here]
  );
  return rows;
}

export async function listMachines() {
  const [rows] = await pool.query('SELECT machine_code AS machineCode, location_id AS locationId FROM wms_bale_machines ORDER BY machine_code');
  return rows.map((r) => ({ ...r, godown: LOCATION_CODES[r.locationId] }));
}

export async function addMachine({ machineCode, locationId }, req) {
  const code = String(machineCode || '').trim().toUpperCase();
  const loc = Number(locationId);
  if (!/^[A-Z0-9]{2,7}$/.test(code)) throw new AppError('A machine code has 2 to 7 letters and digits, for example ATMVM02.', 400);
  if (!LOCATION_CODES[loc]) throw new AppError('Choose the godown of this machine.', 400);
  await pool.query('INSERT INTO wms_bale_machines (machine_code, location_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE location_id = VALUES(location_id)', [code, loc]);
  await recordAudit({ req, module: 'wms', action: 'bale_machine_saved', summary: `Bale machine ${code} set to godown ${LOCATION_CODES[loc]}`, recordType: 'wms_bale_machines', recordLabel: code });
  return { machineCode: code, locationId: loc };
}

/** Take back a wrong scan. A godown person only at their own godown. */
export async function deleteScan(id, req) {
  const [[scan]] = await pool.query('SELECT id, bale_no AS baleNo, location_id AS locationId FROM wms_bale_scans WHERE id = ?', [id]);
  if (!scan || (req.user.scopeLocation && scan.locationId !== req.user.scopeLocation)) throw new AppError('Scanned bale not found.', 404);
  await pool.query('DELETE FROM wms_bale_scans WHERE id = ?', [id]);
  await recordAudit({ req, module: 'wms', action: 'bale_scan_deleted', summary: `Scanned bale ${scan.baleNo} removed`, recordType: 'wms_bale_scans', recordId: id, recordLabel: scan.baleNo });
  return { id };
}
