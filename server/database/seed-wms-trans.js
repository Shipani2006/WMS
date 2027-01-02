/**
 * Loads the existing WMS Trans data as it is in the old system.
 *
 *   npm run db:seed:wms-trans
 *
 * Safe to run again: a row is inserted only if its machine code is not there yet.
 * 42 machines, typed in from the old WMS Trans screen (WMS Configuration). Check the PC names against
 * the old system once: letters like O/0 and I/1 are easy to misread from a screenshot.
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
  // ---- page 2 of the old screen (rows 11-20)
  ['ARCTRD113', 'WIGHMENTSMALL', '10 Ton', 'Cheemasandra-bangalore', '2024-12-20'],
  ['ARCTRD115', 'DESKTOP-4MMPO2P', '10 Ton', 'Dasanapura-bangalore', '2024-12-26'],
  ['ARCTRD116', 'DESKTOP-LK7PBS6', '60 Ton', 'Kundrathur', '2024-12-27'],
  ['ARCTRD118', 'DESKTOP-KDVP9FP', '60 Ton', 'Dasanapura-bangalore', '2024-12-31'],
  ['ARCTRD120', 'DESKTOP-HOLGDNO', '1 Ton', 'Madhavaram', '2025-01-03'],
  ['ARCTRD121', 'DESKTOP-40LT05B', '1 Ton', 'Dasanapura-bangalore', '2025-01-07'],
  ['ARCTRD124', 'DESKTOP-7FA722E', '10 Ton', 'Wagholi- pune', '2025-02-12'],
  ['ARCTRD125', 'DESKTOP-318MGBB', '60 Ton', 'Wagholi- pune', '2025-02-12'],
  ['ARCTRD136', '1TONSYSTEM', '1 Ton', 'Kundrathur', '2025-03-18'],
  ['ARCTRD146', 'DESKTOP-A1MULJE', 'HO', 'HO', '2025-06-18'],
  // ---- page 3 (rows 21-30)
  ['ARCTRD152', 'WIN-5D4QE5KQFOD', '1 Ton', 'Thanjavur', '2025-07-04'],
  ['ARCTRD162', 'DESKTOP-TH5LKDC', '60 Ton', 'Cheemasandra-bangalore', '2025-10-29'],
  ['ARCTRD165', 'DESKTOP-M237KLM', '10 Ton', 'Madhavaram', '2025-11-05'],
  ['ARCTRD168', 'DESKTOP-QBDQ4E0', '60 Ton', 'Bhosari- pune', '2025-11-20'],
  ['ARCTRD169', 'DESKTOP-BQH24NM', '10 Ton', 'Kundrathur', '2025-11-21'],
  ['ARCTRD175', 'DESKTOP-V7I0U7G', '10 Ton', 'Hyderabad', '2025-12-24'],
  ['ARCTRD176', 'DESKTOP-4B1JKNN', '1 Ton', 'Hyderabad', '2026-01-07'],
  ['ARCTRD177', 'DESKTOP-SER66D2', '60 Ton', 'Wagholi- pune', '2026-01-08'],
  ['ARCTRD189', 'DESKTOP-2D14NOQ', '60 Ton', 'Madhavaram', '2026-03-13'],
  ['ARCTRD204', 'ADMIN', 'HO', 'HO', '2026-06-10'],
  // ---- page 4 (rows 31-40)
  ['ARCTRD205', 'DESKTOP-8R9UAFJ', '1 Ton', 'Coimbatore', '2026-06-24'],
  ['ARCTRD206', 'SYS2', '60 Ton', 'Thanjavur', '2026-07-07'],
  ['ARCTRD207', 'SYSTEM1', '10 Ton', 'Thanjavur', '2026-07-16'],
  ['ARCTRD209', 'DESKTOP-3SPRHLO', '60 Ton', 'Hyderabad', '2026-10-01'],
  ['ARCTRD210', 'DESKTOP-QBDQ4E0', 'HO', 'HO', '2026-10-28'],
  ['ARCTRD211', 'LAPTOP-00RAF6OB', 'HO', 'HO', '2026-10-28'],
  ['ARCTRD213', 'DESKTOP-T9STQ83', 'HO', 'HO', '2026-10-29'],
  ['ARCTRD214', 'DESKTOP-QBDQ4E0', 'HO', 'HO', '2026-11-11'],
  ['ARCTRD216', 'AT3', '60 Ton', 'Puducherry', '2026-11-17'],
  ['ARCTRD217', 'SURJITH', 'HO', 'HO', '2026-11-21'],
  // ---- page 5 (rows 41-42)
  ['ARCTRD220', 'DESKTOP-37U38NR', '60 Ton', 'Hyderabad', '2026-12-07'],
  ['ARCTRD221', 'JEEVAAA', 'HO', 'HO', '2026-12-15'],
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
