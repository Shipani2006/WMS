/** Loads the 11 material groups of the old system. Safe to run again.  npm run db:seed:groups */
import { pool } from '../src/config/db.js';

// Spelled as in the old system (including "STAINLESS STELL").
const GROUPS = ['LOCAL BOX', 'WHITE RECORD', 'OLD NEWS PAPER', 'COLOUR RECORD/SIZE', 'NOTE BOOK', 'SACK KRAFT', 'BORA', 'NON GROUP', 'IRON', 'ALUMINIUM', 'STAINLESS STELL'];

try {
  let added = 0;
  for (const name of GROUPS) added += (await pool.query('INSERT IGNORE INTO wms_groups (name) VALUES (?)', [name]))[0].affectedRows;
  console.log(`[seed-groups] ${added} group(s) added, ${GROUPS.length - added} already there.`);
} catch (e) {
  console.error(`[seed-groups] Failed: ${e.message}`); process.exitCode = 1;
} finally {
  await pool.end();
}
