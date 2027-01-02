#!/usr/bin/env node
/**
 * `npm run simulate`: a whole pretend weighbridge in one command. It starts the
 * simulator (scale and two cameras) and one agent for each bridge, for the old
 * single-site setting. Put this in server/.env and restart the server:
 *
 *   WEIGHBRIDGE_AGENTS={"Weighment One":"http://127.0.0.1:9000","Weighment Two":"http://127.0.0.1:9001"}
 *
 * Set the weight on http://localhost:8090. Every reading is marked TEST. The
 * server ignores this setting once any scale is registered; to try registered
 * scales, run simulator.js and one agent for each key (see simulator.js).
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startSimulator } from './simulator.js';

const sim = startSimulator();
const agentFile = fileURLToPath(new URL('./agent.js', import.meta.url));
const cameras = 'http://cam:p%40ss@127.0.0.1:8081/1.jpg,http://cam:p%40ss@127.0.0.1:8081/2.jpg';

let stopping = false;
const agents = [9000, 9001].map((port) => spawn(process.execPath,
  [agentFile, '--tcp', '127.0.0.1:4001', '--port', String(port), '--mark-simulated', '--cameras', cameras],
  { stdio: 'inherit' }));

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const a of agents) a.kill();
  sim.stop();
  process.exitCode = code;
}

// half a pretend weighbridge is worse than none: if one agent cannot start, say so and end
for (const a of agents) a.on('exit', () => { if (!stopping) { console.error('[simulate] an agent stopped; is its port already in use?'); stop(1); } });
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

console.log('[simulate] control page http://localhost:8090, agents on ports 9000 and 9001. Ctrl+C stops everything.');
