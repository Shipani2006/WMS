/** Loads the 6 items of the old NetEntry Material Mapping screen. Safe to run again.  npm run db:seed:net-entry */
import { pool } from '../src/config/db.js';

// In the order of the old screen. '1001-LOCAL BOX' is not in the group mapping, so it is added to the items here.
const ITEMS = ['4001-NOTE BOOK', '2001-WHITE RECORD', '2002-UNSORTED TEXTBOOK', '3001-OLD NEWS PAPER', '5001-COLOUR RECORD / SIZE', '1001-LOCAL BOX'];

try {
  let added = 0;
  for (const name of ITEMS) {
    await pool.query('INSERT IGNORE INTO wms_items (name) VALUES (?)', [name]);
    const [[item]] = await pool.query('SELECT id FROM wms_items WHERE name = ?', [name]);
    added += (await pool.query('INSERT IGNORE INTO wms_net_entry_items (item_id) VALUES (?)', [item.id]))[0].affectedRows;
  }
  console.log(`[seed-net-entry] ${added} item(s) added, ${ITEMS.length - added} already there.`);
} catch (e) {
  console.error(`[seed-net-entry] Failed: ${e.message}`); process.exitCode = 1;
} finally {
  await pool.end();
}
