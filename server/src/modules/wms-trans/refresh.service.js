/** WMS Trans > Masters > Refresh: marks "the masters changed, load them again" (table wms_master_refreshes). */
import { pool } from '../../config/db.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';

export async function lastRefresh() {
  const [[row]] = await pool.query('SELECT id, refreshed_by AS refreshedBy, refreshed_at AS refreshedAt FROM wms_master_refreshes ORDER BY id DESC LIMIT 1');
  return row || null;
}

export async function refreshMasters(req) {
  // pressing it again within a few seconds just shows the last refresh
  const [[recent]] = await pool.query('SELECT id FROM wms_master_refreshes WHERE refreshed_at > UTC_TIMESTAMP() - INTERVAL 5 SECOND LIMIT 1');
  if (recent) return lastRefresh();
  const by = req.user?.username || req.user?.name || 'unknown';
  const [res] = await pool.query('INSERT INTO wms_master_refreshes (refreshed_by) VALUES (?)', [by]);
  await recordAudit({ req, module: 'wms-trans', action: 'created', summary: 'Refreshed the masters', recordType: 'wms_master_refreshes', recordId: res.insertId, recordLabel: 'Refresh', oldValues: null, newValues: { refreshedBy: by } });
  return lastRefresh();
}
