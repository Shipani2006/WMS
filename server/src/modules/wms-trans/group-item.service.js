/** WMS Trans > Masters > Group Item Mapping: which item (material) belongs to which group. */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { withKeyLock } from '../../utils/keyedLock.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const SELECT = `
  SELECT m.id, m.group_id AS groupId, g.name AS groupName, m.item_id AS itemId, i.name AS materialName
    FROM wms_group_items m
    JOIN wms_groups g ON g.id = m.group_id
    JOIN wms_items i ON i.id = m.item_id`;

const check = (errors, status = 400) => { if (Object.keys(errors).length) throw new AppError('Check the highlighted fields.', status, { errors }); };

export async function listItems() {
  const [rows] = await pool.query('SELECT id, name FROM wms_items ORDER BY name');
  return rows;
}

export async function listMappings() {
  const [rows] = await pool.query(`${SELECT} ORDER BY m.id`);
  return rows;
}

async function getMapping(id) {
  const [[row]] = await pool.query(`${SELECT} WHERE m.id = ?`, [Number(id)]);
  if (!row) throw new AppError('Mapping not found.', 404);
  return row;
}

async function validate(body, selfId = 0) {
  const errors = {};
  const groupId = Number(body.groupId); const itemId = Number(body.itemId);
  const [[g]] = await pool.query('SELECT id FROM wms_groups WHERE id = ?', [groupId || 0]);
  const [[i]] = await pool.query('SELECT id FROM wms_items WHERE id = ?', [itemId || 0]);
  if (!g) errors.groupId = 'Choose a group';
  if (!i) errors.itemId = 'Choose an item';
  check(errors);
  // an item sits in one group only: in two, its stock would be counted twice in the stock reports
  const [[other]] = await pool.query('SELECT g2.name FROM wms_group_items m2 JOIN wms_groups g2 ON g2.id = m2.group_id WHERE m2.item_id = ? AND m2.id <> ? LIMIT 1', [itemId, Number(selfId) || 0]);
  if (other) check({ itemId: `This item is already in the group ${other.name}` }, 409);
  return { groupId, itemId };
}

const audit = (req, action, summary, m, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_group_items', recordId: m.id, recordLabel: `${m.groupName} / ${m.materialName}`, oldValues, newValues });

const dup = (e) => { if (e.code === 'ER_DUP_ENTRY') check({ itemId: 'This item is already in that group' }, 409); throw e; };

export async function createMapping(req, body) {
  return withKeyLock(`gi:${Number(body?.itemId) || 0}`, () => createMappingNow(req, body));
}

async function createMappingNow(req, body) {
  const { groupId, itemId } = await validate(body, 0);
  try {
    const [res] = await pool.query('INSERT INTO wms_group_items (group_id, item_id) VALUES (?,?)', [groupId, itemId]);
    const m = await getMapping(res.insertId);
    await audit(req, 'created', `Mapped ${m.materialName} to ${m.groupName}`, m, null, { group: m.groupName, item: m.materialName });
    return m;
  } catch (e) { return dup(e); }
}

export async function updateMapping(req, id, body) {
  return withKeyLock(`gi:${Number(body?.itemId) || 0}`, () => updateMappingNow(req, id, body));
}

async function updateMappingNow(req, id, body) {
  const before = await getMapping(id);
  const { groupId, itemId } = await validate(body, before.id);
  try {
    await pool.query('UPDATE wms_group_items SET group_id = ?, item_id = ? WHERE id = ?', [groupId, itemId, before.id]);
  } catch (e) { return dup(e); }
  const after = await getMapping(id);
  if (before.groupId !== after.groupId || before.itemId !== after.itemId) {
    await audit(req, 'updated', `Changed mapping ${before.materialName} (${before.groupName})`, after,
      { group: before.groupName, item: before.materialName }, { group: after.groupName, item: after.materialName });
  }
  return after;
}

export async function deleteMapping(req, id) {
  const before = await getMapping(id);
  await pool.query('DELETE FROM wms_group_items WHERE id = ?', [before.id]);
  await audit(req, 'deleted', `Removed ${before.materialName} from ${before.groupName}`, before, { group: before.groupName, item: before.materialName }, null);
}
