/**
 * Register the scales of the weighbridge PCs.
 *   npm run agents -- add <PC name> <godown code> <one|two>
 *   npm run agents -- list
 *   npm run agents -- newkey <PC name> <one|two>     (the old key stops working)
 *   npm run agents -- off <PC name> <one|two>
 */
import { pool } from '../src/config/db.js';
import { LOCATION_CODES } from '../src/modules/wms/wms.service.js';
import { hashKey, newAgentKey } from '../src/modules/wms/agent-hub.service.js';

const [command, station, third, fourth] = process.argv.slice(2);
const bridgeOf = (x) => ({ one: 'Weighment One', two: 'Weighment Two' }[String(x).toLowerCase()]);
const usage = () => { console.log('Usage:\n  add <PC> <godown code> <one|two>\n  list\n  newkey <PC> <one|two>\n  off <PC> <one|two>\nGodown codes:', Object.values(LOCATION_CODES).join(', ')); process.exitCode = 1; };
const showKey = (key) => console.log(`\nKey (shown once - save it as key.txt beside agent.js on that PC):\n${key}\n`);

try {
  if (command === 'list') {
    const [rows] = await pool.query('SELECT station, location_id AS loc, bridge, is_active AS active, last_seen_at AS seen FROM wms_weighbridge_agents ORDER BY station, bridge');
    if (!rows.length) console.log('No scales are registered.');
    console.table(rows.map((r) => ({ PC: r.station, godown: LOCATION_CODES[r.loc], scale: r.bridge, on: r.active ? 'yes' : 'no', 'last seen (UTC)': r.seen ? new Date(r.seen).toISOString().slice(0, 19) : 'never' })));
  } else if (command === 'add') {
    const loc = Number(Object.keys(LOCATION_CODES).find((id) => LOCATION_CODES[id] === String(third).toUpperCase()));
    const bridge = bridgeOf(fourth);
    if (!/^[A-Za-z0-9_-]{2,60}$/.test(station || '') || !loc || !bridge) usage();
    else {
      const key = newAgentKey();
      await pool.query('INSERT INTO wms_weighbridge_agents (station, location_id, bridge, key_hash) VALUES (?, ?, ?, ?)', [station, loc, bridge, hashKey(key)]);
      console.log(`Added ${station} (${LOCATION_CODES[loc]}) ${bridge}.`);
      showKey(key);
    }
  } else if (command === 'newkey' || command === 'off') {
    const bridge = bridgeOf(third);
    if (!station || !bridge) usage();
    else {
      const key = newAgentKey();
      const [r] = command === 'off'
        ? await pool.query('UPDATE wms_weighbridge_agents SET is_active = 0 WHERE station = ? AND bridge = ?', [station, bridge])
        : await pool.query('UPDATE wms_weighbridge_agents SET key_hash = ?, is_active = 1 WHERE station = ? AND bridge = ?', [hashKey(key), station, bridge]);
      if (!r.affectedRows) { console.log('No such scale is registered.'); process.exitCode = 1; }
      else if (command === 'off') console.log(`${station} ${bridge} is switched off.`);
      else showKey(key);
    }
  } else usage();
} catch (e) {
  console.error(e.code === 'ER_DUP_ENTRY' ? 'That scale is already registered. Use newkey for a new key.' : e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
