/** WMS Trans > Masters > NetEntry Mapping: items weighed with a net entry (table wms_net_entry_items). */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

const SELECT = `SELECT n.id, n.item_id AS itemId, i.name AS materialName FROM wms_net_entry_items n JOIN wms_items i ON i.id = n.item_id`;

export async function listNetEntryItems() {
  const [rows] = await pool.query(`${SELECT} ORDER BY n.id`);
  return rows;
}

async function get(id) {
  const [[row]] = await pool.query(`${SELECT} WHERE n.id = ?`, [Number(id)]);
  if (!row) throw new AppError('Mapping not found.', 404);
  return row;
}

const audit = (req, action, summary, n, oldValues, newValues) =>
  recordAudit({ req, module: 'wms-trans', action, summary, recordType: 'wms_net_entry_items', recordId: n.id, recordLabel: n.materialName, oldValues, newValues });

export async function createNetEntryItem(req, body) {
  const itemId = Number(body.itemId) || 0;
  const [[item]] = await pool.query('SELECT id FROM wms_items WHERE id = ?', [itemId]);
  if (!item) throw new AppError('Check the highlighted fields.', 400, { errors: { itemId: 'Choose an item' } });
  try {
    const [res] = await pool.query('INSERT INTO wms_net_entry_items (item_id) VALUES (?)', [itemId]);
    const n = await get(res.insertId);
    await audit(req, 'created', `Added ${n.materialName} to NetEntry mapping`, n, null, { item: n.materialName });
    return n;
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Check the highlighted fields.', 409, { errors: { itemId: 'This item is already mapped' } });
    throw e;
  }
}

export async function deleteNetEntryItem(req, id) {
  const before = await get(id);
  await pool.query('DELETE FROM wms_net_entry_items WHERE id = ?', [before.id]);
  await audit(req, 'deleted', `Removed ${before.materialName} from NetEntry mapping`, before, { item: before.materialName }, null);
}
