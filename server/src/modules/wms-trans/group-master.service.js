/** WMS Trans > Masters > Group Master: material groups (table wms_groups). */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase() : '');
// a name needs a letter or digit and no < >
const badName = (v) => /[<>]/.test(v) || !/[A-Z0-9]/i.test(v);
const fail = (msg, status = 400) => new AppError('Check the highlighted fields.', status, { errors: { name: msg } });

const audit = (req, action, summary, g, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_groups', recordId: g.id, recordLabel: g.name, oldValues, newValues });

async function get(id) {
  const [[row]] = await pool.query('SELECT id, name FROM wms_groups WHERE id = ?', [Number(id)]);
  if (!row) throw new AppError('Group not found.', 404);
  return row;
}

function validName(body) {
  const name = clean(body.name);
  if (!name) throw fail('Group name is required');
  if (name.length > 80) throw fail('Keep it under 80 characters');
  if (badName(name)) throw fail('Use letters and digits; < and > are not allowed');
  return name;
}

export async function listGroups() {
  const [rows] = await pool.query('SELECT id, name FROM wms_groups ORDER BY id');
  return rows;
}

export async function createGroup(req, body) {
  const name = validName(body);
  try {
    const [res] = await pool.query('INSERT INTO wms_groups (name) VALUES (?)', [name]);
    const g = await get(res.insertId);
    await audit(req, 'created', `Created group ${g.name}`, g, null, { name: g.name });
    return g;
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw fail('This group already exists', 409);
    throw e;
  }
}

export async function updateGroup(req, id, body) {
  const before = await get(id);
  const name = validName(body);
  try {
    await pool.query('UPDATE wms_groups SET name = ? WHERE id = ?', [name, before.id]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw fail('This group already exists', 409);
    throw e;
  }
  const after = await get(id);
  // the imported purchase rows keep the group as text: rename them too, or the report shows two groups
  if (before.name !== after.name) await pool.query('UPDATE wms_trans_partywise SET material_group = ? WHERE material_group = ?', [after.name, before.name]);
  if (before.name !== after.name) await audit(req, 'updated', `Renamed group ${before.name} to ${after.name}`, after, { name: before.name }, { name: after.name });
  return after;
}

export async function deleteGroup(req, id) {
  const before = await get(id);
  try {
    await pool.query('DELETE FROM wms_groups WHERE id = ?', [before.id]);
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') throw new AppError('This group still has items mapped to it. Remove those in Group Item Mapping first.', 409);
    throw e;
  }
  await audit(req, 'deleted', `Deleted group ${before.name}`, before, { name: before.name }, null);
}
