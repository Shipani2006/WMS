/**
 * Loads the existing WMS Trans data as it is in the old system.
 *
 *   npm run db:seed:wms-trans
 *
 * Safe to run again: a row is inserted only if its machine code is not there yet.
 * Add more rows to the arrays below (or send them as a CSV) as the old data is collected.
 */
import { pool } from '../src/config/db.js';

// [machine_code, pc_name, weighment_system, location, config_date]
const MACHINES = [
  ['ARCTRD172', 'DESKTOP-NG0PCSN', '10 Ton', 'Harlur-bangalore', '2024-05-09'],
  ['ARCTRD24', 'ADMIN', '1 Ton', 'Harlur-bangalore', '2024-05-09'],
  ['ARCTRD31', 'ADMIN-2', '10 Ton', 'Coimbatore', '2024-05-09'],
  ['ARCTRD33', 'ADMIN', '60 Ton', 'Harlur-bangalore', '2024-05-09'],
  ['ARCTRD41', 'ADMIN-PC', '60 Ton', 'Coimbatore', '2024-05-09'],
  ['ARCTRD59', 'AT5', '10 Ton', 'Puducherry', '2024-05-09'],
  ['ARCTRD60', 'DESKTOP-6OJK5GC', '1 Ton', 'Puducherry', '2024-05-09'],
  ['ARCTRD84', 'SPR006', 'HO', 'HO', '2024-05-28'],
  ['ARCTRD85', 'DESKTOP-7NB6IN0', '1 Ton', 'Cheemasandra-bangalore', '2024-05-29'],
  ['ARCTRD142', 'SPR395', 'HO', 'HO', '2024-07-10'],
];

async function run() {
  try {
    let added = 0;
    for (const row of MACHINES) {
      const [r] = await pool.query(
        'INSERT IGNORE INTO wms_machines (machine_code, pc_name, weighment_system, location, config_date) VALUES (?,?,?,?,?)',
        row
      );
      added += r.affectedRows;
    }
    console.log(`[seed-wms-trans] ${added} machine(s) added, ${MACHINES.length - added} already there.`);
  } finally {
    await pool.end();
  }
}
run().catch((e) => { console.error(`[seed-wms-trans] Failed: ${e.message}`); process.exit(1); });
