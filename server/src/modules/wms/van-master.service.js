/**
 * WMS Trans > Van > Van Master: the vans a purchase order and a van sheet can be raised for (table wms_vans).
 * Before this screen existed the four rows came from migration 105 and there was no way to add, rename or retire a van.
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { withKeyLock } from '../../utils/keyedLock.js';

const SELECT = 'SELECT id, vehicle_number AS vehicleNumber, is_active AS isActive FROM wms_vans';

// a vehicle number is compared without its spaces, so "TN 00 VA 0001" and "TN00VA0001" are the same van
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase() : '');
const bare = (v) => clean(v).replace(/ /g, '');
const check = (errors) => { if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 400, { errors }); };

export async function listVans({ includeInactive = false } = {}) {
  const [rows] = await pool.query(`${SELECT}${includeInactive ? '' : ' WHERE is_active = 1'} ORDER BY vehicle_number`);
  return rows.map((r) => ({ ...r, isActive: !!r.isActive }));
}

async function get(id) {
  const [[row]] = await pool.query(`${SELECT} WHERE id = ?`, [Number(id)]);
  if (!row) throw new AppError('Van not found.', 404);
  return { ...row, isActive: !!row.isActive };
}

async function validate(body, { id = 0 } = {}) {
  const errors = {};
  const vehicleNumber = clean(body.vehicleNumber);
  if (!vehicleNumber) errors.vehicleNumber = 'Vehicle number is required';
  else if (vehicleNumber.length > 40) errors.vehicleNumber = 'Keep it under 40 characters';
  else if (!/^[A-Z0-9 ]+$/.test(vehicleNumber)) errors.vehicleNumber = 'Use letters and digits only';
  else {
    // same number already on another van, spaces ignored
    const [[dup]] = await pool.query(
      "SELECT id FROM wms_vans WHERE REPLACE(vehicle_number, ' ', '') = ? AND id <> ? LIMIT 1",
      [bare(vehicleNumber), Number(id) || 0]
    );
    if (dup) errors.vehicleNumber = 'This vehicle number is already on the list';
  }
  check(errors);
  return { vehicleNumber, isActive: body.isActive === undefined ? true : !!body.isActive };
}

// one at a time, so the same number cannot be added twice with different spacing
export const createVan = (body, req) => withKeyLock('van', () => createVanNow(body, req));
export const updateVan = (id, body, req) => withKeyLock('van', () => updateVanNow(id, body, req));

async function createVanNow(body, req) {
  const { vehicleNumber, isActive } = await validate(body);
  const [r] = await pool.query('INSERT INTO wms_vans (vehicle_number, is_active) VALUES (?, ?)', [vehicleNumber, isActive ? 1 : 0]);
  await recordAudit({
    req, module: 'wms', action: 'created', summary: `Added van ${vehicleNumber}`,
    recordType: 'wms_vans', recordId: r.insertId, recordLabel: vehicleNumber, newValues: { vehicleNumber, isActive },
  });
  return get(r.insertId);
}

async function updateVanNow(id, body, req) {
  const before = await get(id);
  const { vehicleNumber, isActive } = await validate(body, { id: before.id });
  await pool.query('UPDATE wms_vans SET vehicle_number = ?, is_active = ? WHERE id = ?', [vehicleNumber, isActive ? 1 : 0, before.id]);
  await recordAudit({
    req, module: 'wms', action: 'updated', summary: `Edited van ${vehicleNumber}`,
    recordType: 'wms_vans', recordId: before.id, recordLabel: vehicleNumber,
    oldValues: { vehicleNumber: before.vehicleNumber, isActive: before.isActive }, newValues: { vehicleNumber, isActive },
  });
  return get(before.id);
}

/**
 * A van that has been used is never deleted, only retired, so its old orders and sheets still read correctly.
 * An unused van is removed outright.
 */
export async function deleteVan(id, req) {
  const before = await get(id);
  const [[used]] = await pool.query(
    "SELECT COUNT(*) AS n FROM wms_van_orders WHERE REPLACE(vehicle_number, ' ', '') = ?",
    [before.vehicleNumber.replace(/ /g, '')]
  );
  if (Number(used.n) > 0) {
    if (!before.isActive) return { id: before.id, retired: true };
    await pool.query('UPDATE wms_vans SET is_active = 0 WHERE id = ?', [before.id]);
    await recordAudit({
      req, module: 'wms', action: 'updated', summary: `Retired van ${before.vehicleNumber} (${used.n} purchase orders keep it)`,
      recordType: 'wms_vans', recordId: before.id, recordLabel: before.vehicleNumber,
      oldValues: { isActive: true }, newValues: { isActive: false },
    });
    return { id: before.id, retired: true };
  }
  await pool.query('DELETE FROM wms_vans WHERE id = ?', [before.id]);
  await recordAudit({
    req, module: 'wms', action: 'deleted', summary: `Deleted van ${before.vehicleNumber}`,
    recordType: 'wms_vans', recordId: before.id, recordLabel: before.vehicleNumber, oldValues: before,
  });
  return { id: before.id, retired: false };
}
