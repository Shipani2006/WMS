/** The agent against the pretend devices. Needs no database and no server: npm test */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startSimulator } from './simulator.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sim = startSimulator({ scalePort: 4391, cameraPort: 8391, controlPort: 0 });
const cameras = ['http://cam:p%40ss@127.0.0.1:8391/1.jpg', 'http://cam:wrong@127.0.0.1:8391/2.jpg', 'http://127.0.0.1:1/3.jpg'].join(',');
const agent = spawn(process.execPath, [path.join(here, 'agent.js'), '--tcp', '127.0.0.1:4391', '--port', '9391', '--scale', '0.1', '--cameras', cameras, '--mark-simulated'], { stdio: 'ignore' });
const get = async (p) => { const r = await fetch(`http://127.0.0.1:9391${p}`); return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) }; };

let failed = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`ok    ${name}`); } catch (e) { failed += 1; console.log(`FAIL  ${name}: ${e.message}`); }
};
try {
  await wait(1500);
  await check('a settled weight is read, multiplied by --scale and marked', async () => { const r = await get('/reading'); assert.equal(r.status, 200); assert.equal(r.body.weight, 1204); assert.equal(r.body.simulated, true); });
  await check('a moving lorry is refused', async () => { sim.state.moving = true; await wait(600); assert.equal((await get('/reading')).status, 503); sim.state.moving = false; });
  await check('a pulled cable is refused after --stale-ms', async () => { await wait(600); sim.state.sending = false; await wait(2400); assert.equal((await get('/reading')).status, 503); });
  await check('the scale works again without a restart', async () => { sim.state.sending = true; await wait(800); assert.equal((await get('/reading')).status, 200); });
  await check('a Digest login with %40 in the password', async () => { const r = await get('/snapshot/1'); assert.equal(r.status, 200); assert.equal(r.body[0], 0xff); });
  await check('a wrong password is named', async () => { const r = await get('/snapshot/2'); assert.equal(r.status, 502); assert.match(r.body.error, /refused the login/); });
  await check('a camera that is off is named', async () => { const r = await get('/snapshot/3'); assert.equal(r.status, 502); assert.match(r.body.error, /camera 3/); });
} finally {
  agent.kill();
  sim.stop();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
