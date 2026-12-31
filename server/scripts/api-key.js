/**
 * Mint, list and revoke the API keys another application of ours signs in with.
 *
 *   node scripts/api-key.js list
 *   node scripts/api-key.js new "Conversion app - Bhosari" 10 conversions:read,conversions:write
 *   node scripts/api-key.js revoke 3
 *
 * The key is printed ONCE, when it is made, and is not stored anywhere — only its
 * hash is. Lost key, new key. Give it to the other application's developer over
 * something private; never put it in a commit, a chat message or a screenshot.
 */
// --env <file> runs against another settings file, e.g. the local database while the
// shared one is out of reach: node scripts/api-key.js --env .env.bak-local list
import dotenv from 'dotenv';

// The settings must be read BEFORE anything that opens the pool, and a static import
// is hoisted above this file's own code - so everything below is imported by hand,
// after the settings are in place. dotenv never overwrites what is already set, so
// whichever file is read here is the one that counts.
const envAt = process.argv.indexOf('--env');
dotenv.config({ path: envAt > -1 ? process.argv[envAt + 1] : '.env' });
if (envAt > -1) process.argv.splice(envAt, 2);

const { pool } = await import('../src/config/db.js');
const { mintKey } = await import('../src/middleware/apiKey.js');
const { LOCATION_CODES } = await import('../src/modules/wms/wms.service.js');

const [cmd, ...rest] = process.argv.slice(2);

const usage = () => {
  console.log('Usage:\n  node scripts/api-key.js [--env <file>] list'
    + '\n  node scripts/api-key.js new "<name>" <locationId> [scopes]'
    + '\n  node scripts/api-key.js revoke <id>'
    + `\n\nLocations: ${Object.entries(LOCATION_CODES).map(([id, c]) => `${id}=${c}`).join(' ')}`
    + '\nScopes:    <module>.<ACTION>, comma separated, or * for everything.'
    + '\n           modules: masters, stock, weighments, conversions, bales, reports'
    + '\n           actions: READ, CREATE, DELETE   (<module>.* means every action of it)'
    + '\n           a bale conversion app on a phone needs:'
    + '\n             masters.READ,stock.READ,conversions.READ,conversions.CREATE,conversions.DELETE'
    + '\n           add bales.READ,bales.CREATE,bales.DELETE to let it scan stickers too');
};

async function list() {
  const [rows] = await pool.query(
    'SELECT id, name, key_prefix, location_id, scopes, is_active, calls, last_used_at FROM wms_api_clients ORDER BY id'
  );
  if (!rows.length) return console.log('No API clients yet.');
  console.log('id  key        location  active  calls  last used            scopes / name');
  for (const r of rows) {
    console.log(
      String(r.id).padEnd(4) + (`${r.key_prefix}…`).padEnd(11)
      + String(LOCATION_CODES[r.location_id] || r.location_id).padEnd(10)
      + (r.is_active ? 'yes   ' : 'NO    ').padEnd(8)
      + String(r.calls).padEnd(7)
      + String(r.last_used_at || 'never').padEnd(21)
      + `${r.scopes}  ${r.name}`
    );
  }
  return undefined;
}

async function make(name, locationId, scopes) {
  if (!name) throw new Error('Give the client a name, so it can be told apart in the list.');
  const loc = Number(locationId);
  if (!LOCATION_CODES[loc]) throw new Error(`Not a location: ${locationId}. See the list below.`);
  const use = (scopes || 'conversions:read').trim();
  const { key, prefix, hash } = mintKey();
  const [r] = await pool.query(
    'INSERT INTO wms_api_clients (name, key_prefix, key_hash, location_id, scopes) VALUES (?, ?, ?, ?, ?)',
    [name.slice(0, 80), prefix, hash, loc, use]
  );
  console.log(`\nClient ${r.insertId} created: ${name}`);
  console.log(`Location: ${LOCATION_CODES[loc]} (${loc})`);
  console.log(`Scopes:   ${use}`);
  console.log('\n  THE KEY, SHOWN ONCE:\n');
  console.log(`    ${key}\n`);
  console.log('  Send it to them privately. It is not stored and cannot be shown again.');
  console.log('  They send it as:  X-API-Key: <the key>\n');
}

async function revoke(id) {
  const [r] = await pool.query('UPDATE wms_api_clients SET is_active = 0 WHERE id = ?', [Number(id)]);
  console.log(r.affectedRows ? `Client ${id} revoked. It stops working within 15 seconds.` : `No client ${id}.`);
}

try {
  if (cmd === 'list') await list();
  else if (cmd === 'new') await make(rest[0], rest[1], rest[2]);
  else if (cmd === 'revoke') await revoke(rest[0]);
  else usage();
} catch (e) {
  console.error(`\n${e.message}\n`);
  usage();
  process.exitCode = 1;
} finally {
  await pool.end();
}
