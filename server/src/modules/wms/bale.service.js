/**
 * Bale stickers scanned in the app. The bale terminal prints a 40 character QR;
 * the app only reads it. A bale can be scanned once, and only at its own godown.
 *
 *   1-5 bale number, 6-10 material id, 11-18 weight in kg,
 *   19-25 machine code, 26-35 date, 36-40 time
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import * as v from '../../utils/validate.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { LOCATION_CODES, resolveLocation } from './wms.service.js';

/** The sticker's day-month-year as a real calendar date, or null. Also rejects 31-02 and the like. */
function calendarDate(text) {
  const m = /^(\d{2})[-/.](\d{2})[-/.](\d{4})$/.exec(text);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return v.isRealDate(iso) ? iso : null;
}

export function parseBaleCode(code) {
  // a hand scanner ends with Enter, and may add spaces around
  const raw = String(code ?? '').replace(/[\r\n\t]/g, '');
  const text = raw.length === 40 ? raw : raw.trim();
  if (text.length !== 40) throw new AppError(`A bale code has 40 characters; this one has ${text.length}. Scan the sticker again.`, 400);
  const at = (from, to) => text.slice(from - 1, to).trim();
  const weighs = at(11, 18);
  const bale = { baleNo: at(1, 5), materialId: at(6, 10), weight: Number(weighs), machineCode: at(19, 25).toUpperCase(), qrDate: at(26, 35), qrTime: at(36, 40), raw: text };
  if (!bale.baleNo || !bale.materialId || !bale.machineCode) throw new AppError('That bale code is incomplete.', 400);
  // plain digits only: Number() would otherwise read 0x10 as 16 and 1e5 as 100000
  if (!/^\d+(\.\d+)?$/.test(weighs)) throw new AppError(`The weight in that bale code is not a plain number ("${weighs}"). Scan the sticker again.`, 400);
  if (!Number.isFinite(bale.weight) || bale.weight <= 0 || bale.weight > 100_000) throw new AppError('The weight in that bale code is not valid.', 400);
  // a real day on the calendar, not just four digits in the right places
  const iso = calendarDate(bale.qrDate);
  if (!iso) throw new AppError(`The date in that bale code (${bale.qrDate}) is not a real date.`, 400);
  if (iso < '2000-01-01') throw new AppError(`That bale is dated ${bale.qrDate}. Check the bale machine's clock.`, 400);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(bale.qrTime)) throw new AppError(`The time in that bale code (${bale.qrTime}) is not a real time.`, 400);
  // a sticker cannot be printed in the future; one day of slack for a clock that is slightly out
  const today = v.istNow().toISOString().slice(0, 10);
  const tomorrow = new Date(v.istNow().getTime() + 864e5).toISOString().slice(0, 10);
  if (iso > tomorrow) throw new AppError(`That bale is dated ${bale.qrDate}, which is after today (${today}). Check the bale machine's clock.`, 400);
  bale.baleDate = iso;
  return bale;
}

export async function scanBale({ code, locationId }, req) {
  const bale = parseBaleCode(code);
  const here = await resolveLocation({ locationId }, req);
  const [[machine]] = await pool.query('SELECT location_id AS locationId FROM wms_bale_machines WHERE machine_code = ?', [bale.machineCode]);
  if (!machine) throw new AppError(`Bale machine ${bale.machineCode} is not registered. Ask the admin to add it to its godown.`, 400);
  if (machine.locationId !== here) throw new AppError(`This bale belongs to godown ${LOCATION_CODES[machine.locationId]}, not ${LOCATION_CODES[here]}.`, 409);
  // the sticker's material must be one of the Item Master materials, which are named "<code>-<NAME>"
  const [[item]] = await pool.query('SELECT name FROM wms_items WHERE name = ? OR name LIKE ? LIMIT 1', [bale.materialId, `${bale.materialId}-%`]);
  if (!item) throw new AppError(`Material ${bale.materialId} on that sticker is not in the Item Master. Add it, or check the bale machine's material list.`, 400);
  bale.materialName = item.name;
  let id;
  try {
    const [r] = await pool.query(
      `INSERT INTO wms_bale_scans (location_id, machine_code, bale_no, material_id, weight, qr_date, qr_time, raw, scanned_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [here, bale.machineCode, bale.baleNo, bale.materialId, bale.weight, bale.qrDate, bale.qrTime, bale.raw, req.user.username ?? '']
    );
    id = r.insertId;
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError(`Bale ${bale.baleNo} of ${bale.qrDate} ${bale.qrTime} is already scanned.`, 409);
    throw e;
  }
  await recordAudit({
    req, module: 'wms', action: 'bale_scanned',
    summary: `Bale ${bale.baleNo} (${bale.materialName}, ${bale.weight} kg) scanned at ${LOCATION_CODES[here]} from machine ${bale.machineCode}`,
    recordType: 'wms_bale_scans', recordId: id, recordLabel: `${bale.machineCode}/${bale.baleNo}`,
  });
  return { ...bale, id };
}

/** Removes a bale scanned by mistake. Without this the unique key makes a wrong scan permanent. */
export async function removeScan(id, req) {
  const scanId = Number(id) || 0;
  const [[row]] = await pool.query('SELECT * FROM wms_bale_scans WHERE id = ?', [scanId]);
  if (!row) throw new AppError('That bale scan was not found.', 404);
  // a godown person may only undo their own godown's scan
  if (req.user?.scopeLocation && row.location_id !== req.user.scopeLocation) throw new AppError('That bale scan was not found.', 404);
  await pool.query('DELETE FROM wms_bale_scans WHERE id = ?', [scanId]);
  await recordAudit({
    req, module: 'wms', action: 'bale_scan_removed',
    summary: `Bale ${row.bale_no} of ${row.qr_date} ${row.qr_time} (${row.weight} kg) removed from ${LOCATION_CODES[row.location_id]}`,
    recordType: 'wms_bale_scans', recordId: scanId, recordLabel: `${row.machine_code}/${row.bale_no}`, oldValues: row,
  });
  return { id: scanId };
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

/** The name jeeva's screens call it by. One function, so the audit is the same either way. */
export const deleteScan = removeScan;
