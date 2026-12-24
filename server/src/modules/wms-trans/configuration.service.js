/**
 * WMS Trans > Setting > WMS Configuration: the weighbridge machines (table wms_machines).
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { diffValues, recordAudit } from '../audit-logs/audit-logs.service.js';

const SELECT = `
  SELECT id, machine_code AS machineId, pc_name AS pcName, weighment_system AS weighmentSystem,
         location, DATE_FORMAT(config_date, '%Y-%m-%d') AS date
    FROM wms_machines`;

const text = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

export async function listMachines() {
  const [rows] = await pool.query(`${SELECT} ORDER BY config_date, machine_code`);
  return rows;
}

async function getMachine(id) {
  const [rows] = await pool.query(`${SELECT} WHERE id = ?`, [Number(id)]);
  if (!rows[0]) throw new AppError('Machine not found.', 404);
  return rows[0];
}

export async function updateMachine(req, id, body) {
  const before = await getMachine(id);
  const pcName = text(body.pcName);
  const weighmentSystem = text(body.weighmentSystem);
  const location = text(body.location);
  const errors = {};
  if (!pcName) errors.pcName = 'PC name is required';
  if (!weighmentSystem) errors.weighmentSystem = 'Weighment system is required';
  if (!location) errors.location = 'Location is required';
  if (pcName.length > 80) errors.pcName = 'Keep it under 80 characters';
  if (weighmentSystem.length > 30) errors.weighmentSystem = 'Keep it under 30 characters';
  if (location.length > 80) errors.location = 'Keep it under 80 characters';
  for (const [k, value] of Object.entries({ pcName, weighmentSystem, location })) if (/[<>]/.test(value)) errors[k] = 'Remove < and > characters';
  if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', 400, { errors });

  await pool.query('UPDATE wms_machines SET pc_name = ?, weighment_system = ?, location = ? WHERE id = ?', [pcName, weighmentSystem, location, before.id]);
  const after = await getMachine(id);
  const { oldValues, newValues, changed } = diffValues(before, after, ['pcName', 'weighmentSystem', 'location']);
  if (changed) {
    await recordAudit({ req, module: 'wms-trans', action: 'updated', summary: `Edited machine ${before.machineId}`, recordType: 'wms_machines', recordId: before.id, recordLabel: before.machineId, oldValues, newValues });
  }
  return after;
}

export async function deleteMachine(req, id) {
  const before = await getMachine(id);
  await pool.query('DELETE FROM wms_machines WHERE id = ?', [before.id]);
  await recordAudit({ req, module: 'wms-trans', action: 'deleted', summary: `Deleted machine ${before.machineId}`, recordType: 'wms_machines', recordId: before.id, recordLabel: before.machineId, oldValues: before });
}
