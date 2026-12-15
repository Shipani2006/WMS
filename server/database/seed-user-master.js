/**
 * Loads the WMS Trans locations and User Master users.
 *
 *   npm run db:seed:user-master
 *
 * Users come from database/data/user-master.local.json (NOT committed: it holds real passwords).
 * Copy user-master.example.json to user-master.local.json and fill it in. If the file is missing,
 * only the locations are loaded. Passwords are stored encrypted plus a bcrypt hash. Safe to run again:
 * a user that already exists gets the password from the file.
 * Delete the .local.json file once the users are loaded.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { encrypt } from '../src/utils/secretBox.js';
import { pool } from '../src/config/db.js';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'user-master.local.json');

// The locations of the old system, spelled exactly as it spells them.
const LOCATIONS = [
  'Cheemasandra-bangalore', 'Madhavaram', 'Kundrathur', 'Puducherry', 'Coimbatore', 'Harlur-bangalore',
  'Thanjavur', 'Dasanapura-bangalore', 'Wagholi- pune', 'Bhosari- pune', 'Hyderabad',
];
const PROTECTED = new Set(['admin1', 'hoadmin']); // accounts that must not be deleted

async function run() {
  try {
    for (const name of LOCATIONS) await pool.query('INSERT IGNORE INTO wms_locations (name) VALUES (?)', [name]);
    console.log(`[seed-user-master] ${LOCATIONS.length} locations ready.`);

    if (!fs.existsSync(FILE)) {
      console.log('[seed-user-master] No database/data/user-master.local.json - users not loaded.');
      return;
    }
    const rows = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const [locs] = await pool.query('SELECT id, name FROM wms_locations');
    const locId = Object.fromEntries(locs.map((l) => [l.name, l.id]));

    let added = 0;
    for (const r of rows) {
      if (!locId[r.location]) throw new Error(`Unknown location "${r.location}" for user "${r.userName}"`);
      const hash = await bcrypt.hash(String(r.password), 10);
      const [res] = await pool.query(
        'INSERT INTO wms_users (user_name, location_id, password_hash, password_enc, status, is_protected) VALUES (?,?,?,?,?,?) ' +
          'ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), password_enc = VALUES(password_enc)',
        [r.userName, locId[r.location], hash, encrypt(r.password), r.status === 'Inactive' ? 'Inactive' : 'Active', PROTECTED.has(r.userName.toLowerCase()) ? 1 : 0]
      );
      added += res.affectedRows === 1 ? 1 : 0;
    }
    console.log(`[seed-user-master] ${added} user(s) added, ${rows.length - added} updated.`);
  } finally {
    await pool.end();
  }
}
run().catch((e) => { console.error(`[seed-user-master] Failed: ${e.message}`); process.exit(1); });
