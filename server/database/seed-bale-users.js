/** Loads the 35 bale users of the old Bale User Mapping screen. Safe to run again.  npm run db:seed:bale-users */
import { pool } from '../src/config/db.js';

// [User ID, user name, location], in the order of the old screen.
const ROWS = [
  [3, 'ROHIT', 'Cheemasandra-bangalore'], [2, 'MAHESH', 'Cheemasandra-bangalore'], [3, 'SANTHOSH', 'Harlur-bangalore'],
  [1, 'GOPI', 'Kundrathur'], [3, 'SARAVANAN', 'Kundrathur'], [4, 'BALAJI', 'Kundrathur'], [1, 'MOORTHY', 'Madhavaram'],
  [2, 'CHARLES', 'Madhavaram'], [3, 'ESAKKIRAJA', 'Madhavaram'], [1, 'ASHOK SEKAR', 'Puducherry'],
  [2, 'AVEENAASH', 'Puducherry'], [3, 'PARVIN', 'Puducherry'], [4, 'SAMBATH', 'Puducherry'], [1, 'DINESH', 'Thanjavur'],
  [3, 'PRAKASH', 'Hyderabad'], [3, 'SIVANESAN', 'Thanjavur'], [5, 'BHAGIRATHI', 'Thanjavur'], [4, 'RANJITH KUMAR', 'Hyderabad'],
  [4, 'KARTHICK RAJA', 'Coimbatore'], [5, 'RAJARAJAN', 'Kundrathur'], [1, 'SANDEEP', 'Wagholi- pune'], [3, 'SUNIL', 'Wagholi- pune'],
  [2, 'VANNIYA PERUMAL', 'Dasanapura-bangalore'], [1, 'NIVASKANNAN', 'Coimbatore'], [2, 'SURESH', 'Coimbatore'],
  [2, 'KRISHNA KUMAR', 'Kundrathur'], [6, 'ARUN KUMAR', 'Kundrathur'], [4, 'SRIRAM', 'Madhavaram'], [4, 'GUNA', 'Thanjavur'],
  [4, 'KANNAN', 'Dasanapura-bangalore'], [1, 'PRASHANTH', 'Cheemasandra-bangalore'], [1, 'SAKTHI', 'Dasanapura-bangalore'],
  [5, 'RAJESH', 'Dasanapura-bangalore'], [2, 'GANESH', 'Harlur-bangalore'], [4, 'Naresh', 'Cheemasandra-bangalore'],
];

try {
  const [locs] = await pool.query('SELECT id, name FROM wms_locations');
  const locId = Object.fromEntries(locs.map((l) => [l.name, l.id]));
  let added = 0;
  for (const [no, name, location] of ROWS) {
    if (!locId[location]) throw new Error(`Unknown location "${location}"`);
    added += (await pool.query('INSERT IGNORE INTO wms_bale_users (user_no, user_name, location_id) VALUES (?,?,?)', [no, name, locId[location]]))[0].affectedRows;
  }
  console.log(`[seed-bale-users] ${added} bale user(s) added, ${ROWS.length - added} already there.`);
} catch (e) {
  console.error(`[seed-bale-users] Failed: ${e.message}`); process.exitCode = 1;
} finally {
  await pool.end();
}
