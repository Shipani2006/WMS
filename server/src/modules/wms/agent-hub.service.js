/**
 * The weighbridge agents. Each PC's agent opens the connection to this server
 * (a server outside the godown cannot reach in), and weight and photo requests
 * travel back down it. The live connections are held in memory: run ONE server process.
 */
import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { acceptKey, frame, OP, reader } from './ws-lite.js';

export const AGENT_PATH = '/api/weighbridge/agent';
export const hashKey = (key) => createHash('sha256').update(String(key)).digest('hex');
export const newAgentKey = () => `wbk_${randomBytes(24).toString('hex')}`;

const links = new Map(); // agent row id -> { socket, pending: Map, alive }
let nextRequest = 0;

function drop(id, link) {
  if (links.get(id) === link) links.delete(id);
  for (const p of link.pending.values()) p.reject(new Error('the agent disconnected'));
  link.pending.clear();
  link.socket.destroy();
}

async function accept(req, socket) {
  const refuse = (code, text) => socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
  const wsKey = req.headers['sec-websocket-key'];
  const key = String(req.headers['x-agent-key'] || '');
  if (!wsKey || !key) return refuse(401, 'Unauthorized');
  const [[row]] = await pool.query('SELECT id, station, bridge, key_hash AS keyHash FROM wms_weighbridge_agents WHERE key_hash = ? AND is_active = 1', [hashKey(key)]);
  if (!row) return refuse(401, 'Unauthorized');

  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey(wsKey)}\r\n\r\n`);
  socket.setNoDelay(true);
  const old = links.get(row.id);
  if (old) drop(row.id, old);
  const link = { socket, pending: new Map(), alive: true, keyHash: row.keyHash };
  links.set(row.id, link);

  const feed = reader((op, data) => {
    link.alive = true;
    if (op === OP.PING) return socket.write(frame(OP.PONG, data));
    if (op === OP.CLOSE) return drop(row.id, link);
    if (op !== OP.TEXT) return undefined;
    try {
      const msg = JSON.parse(data.toString('utf8'));
      const wait = link.pending.get(msg.id);
      if (wait) {
        link.pending.delete(msg.id);
        wait.resolve({ status: Number(msg.status), type: String(msg.type || ''), buffer: Buffer.from(String(msg.body || ''), 'base64') });
      }
    } catch { /* not ours; ignored */ }
    return undefined;
  });
  socket.on('data', (chunk) => { if (!feed(chunk)) drop(row.id, link); });
  socket.on('error', () => drop(row.id, link));
  socket.on('close', () => drop(row.id, link));
  await pool.query('UPDATE wms_weighbridge_agents SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [row.id]);
  console.log(`[weighbridge] agent connected: ${row.station} ${row.bridge}`);
  return undefined;
}

/** Ping every 10 seconds; an agent that went quiet, or whose key was switched off, is dropped. */
async function heartbeat() {
  if (!links.size) return;
  const [rows] = await pool.query('SELECT id, key_hash AS keyHash FROM wms_weighbridge_agents WHERE is_active = 1 AND id IN (?)', [[...links.keys()]]);
  const active = new Map(rows.map((r) => [r.id, r.keyHash]));
  for (const [id, link] of links) {
    if (active.get(id) !== link.keyHash || !link.alive) { drop(id, link); continue; }
    link.alive = false;
    link.socket.write(frame(OP.PING));
  }
  await pool.query('UPDATE wms_weighbridge_agents SET last_seen_at = UTC_TIMESTAMP() WHERE id IN (?)', [[...active.keys()]]);
}

export function attachAgentHub(server) {
  server.on('upgrade', (req, socket) => {
    socket.on('error', () => {});
    if (String(req.url || '').split('?')[0] !== AGENT_PATH) return socket.destroy();
    return accept(req, socket).catch((e) => { console.error(`[weighbridge] agent refused: ${e.message}`); socket.destroy(); });
  });
  const timer = setInterval(() => heartbeat().catch((e) => console.error(`[weighbridge] heartbeat: ${e.message}`)), 10_000);
  timer.unref();
  return () => { clearInterval(timer); for (const [id, link] of links) drop(id, link); };
}

function ask(link, path, timeoutMs) {
  nextRequest += 1;
  const id = nextRequest;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { link.pending.delete(id); reject(Object.assign(new Error('did not respond in time'), { name: 'TimeoutError' })); }, timeoutMs);
    link.pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    link.socket.write(frame(OP.TEXT, JSON.stringify({ id, path })));
  });
}

/** GET a path from an agent, whichever way it is connected: { status, type, buffer }. */
export async function agentGet(target, path, timeoutMs) {
  if (target.url) {
    const res = await fetch(`${target.url}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
    return { status: res.status, type: res.headers.get('content-type') || '', buffer: Buffer.from(await res.arrayBuffer()) };
  }
  const link = links.get(target.agentId);
  if (!link) throw new Error(`the agent on ${target.station} is not connected`);
  return ask(link, path, timeoutMs);
}

async function activeAgents() {
  const [rows] = await pool.query('SELECT id, station, location_id AS locationId, bridge FROM wms_weighbridge_agents WHERE is_active = 1 ORDER BY station, bridge');
  return rows;
}
const mayUse = (user, row) => !user?.scopeLocation || row.locationId === user.scopeLocation;

/** The weighbridge PCs this user may use, and whether each scale is connected. */
export async function stations(user) {
  return (await activeAgents()).filter((r) => mayUse(user, r))
    .map((r) => ({ station: r.station, locationId: r.locationId, bridge: r.bridge, connected: links.has(r.id) }));
}

/**
 * The scale meant by this user's request. Returns { registered, target }:
 * registered scales are never guessed between and never replaced by a made-up figure.
 * With no scale registered at all, the old WEIGHBRIDGE_AGENTS setting still applies.
 */
export async function pickScale(user, bridge, station = '') {
  const all = await activeAgents();
  if (!all.length) {
    const url = env.weighbridge.agents[bridge];
    return { registered: false, target: url ? { url } : null };
  }
  let mine = all.filter((r) => r.bridge === bridge);
  if (station) {
    mine = mine.filter((r) => r.station === station);
    if (!mine.length) throw new AppError(`No scale is registered for ${station} on ${bridge}.`, 503);
    if (!mayUse(user, mine[0])) throw new AppError('That weighbridge PC belongs to another godown.', 403);
  } else {
    mine = mine.filter((r) => mayUse(user, r));
    if (!mine.length) throw new AppError(`No scale is registered for ${bridge} at your godown.`, 503);
    if (mine.length > 1) throw new AppError('Choose the weighbridge PC first.', 400);
  }
  return { registered: true, target: { agentId: mine[0].id, station: mine[0].station } };
}
