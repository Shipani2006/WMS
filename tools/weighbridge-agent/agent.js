#!/usr/bin/env node
/**
 * Weighbridge agent - runs on the PC beside one weighbridge.
 *
 * The indicator is cabled to that PC, so the API server (which lives elsewhere)
 * cannot read it. This agent holds the live weight and serves it over HTTP:
 *
 *     GET /reading   ->  { "weight": 12040, "stable": true, "at": "...", "raw": "+0012040 kg" }
 *     GET /health    ->  { "ok": true, "source": "serial", "lastAt": "..." }
 *
 * The agent opens the connection to the WMS server itself (--server, --key-file);
 * register the scale there first with `npm run agents -- add`. The old way, the
 * server calling this PC (WEIGHBRIDGE_AGENTS in server/.env), still works while
 * no scale is registered.
 *
 *   node agent.js --serial COM3 --baud 9600 --server https://wms.example --key-file key.txt
 *
 * Run one agent per bridge, each with its own key file and port.
 *
 *   node agent.js --serial COM3 --baud 9600 --port 9000
 *   node agent.js --tcp 10.0.0.50:4001 --port 9000
 *   node agent.js --demo --port 9000          (no hardware; for wiring the app up)
 *
 * Over https, name the server's certificate so this PC will trust it:
 *
 *   node agent.js --serial COM3 --server https://wms --key-file key.txt --ca-file server.crt
 *
 * Serial needs the `serialport` package; TCP and demo need nothing but Node.
 *
 * STABILITY: an indicator streams continuously and the number wobbles while the
 * lorry settles. A value counts as stable only after it repeats --stable-reads
 * times in a row, and /reading answers stable:false until then, so a weight is
 * never taken mid-settle.
 */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptKey, frame, OP, reader } from './ws-lite.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : (args[i + 1] ?? true);
};
const has = (name) => args.includes(`--${name}`);

const CONF = {
  serial: flag('serial'),
  baud: Number(flag('baud', 9600)),
  tcp: flag('tcp'),
  demo: has('demo'),
  port: Number(flag('port', 9000)),
  stableReads: Number(flag('stable-reads', 3)),
  // a reading older than this is refused, for example when the cable is out
  staleMs: Number(flag('stale-ms', 2000)),
  // multiplies the reading (the old WMS: 10 / TwoTons on the second scale)
  scale: Number(flag('scale', 1)),
  server: flag('server'),
  key: flag('key'),
  keyFile: flag('key-file'),
  markSimulated: has('mark-simulated'),
  // https. --ca-file trusts the WMS server's own certificate when it is
  // self-signed (the usual case on an office network); --tls-key/--tls-cert
  // make this agent serve https on its own port, which only matters in the old
  // arrangement where the server calls the agent instead of the other way round.
  caFile: flag('ca-file'),
  tlsKey: flag('tls-key'),
  tlsCert: flag('tls-cert'),
  logFile: flag('log-file'),
  // Most Indian indicators send a sign, digits and an optional unit. Override
  // with --pattern when yours differs; the first capture group is the number.
  pattern: new RegExp(String(flag('pattern', '([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?')), ''),
  // Comma-separated camera snapshot URLs, in order. The cameras share this PC's
  // network; the API usually cannot reach them, so it asks the agent instead.
  cameras: String(flag('cameras', '')).split(',').map((u) => u.trim()).filter(Boolean),
  snapshotTimeoutMs: Number(flag('snapshot-timeout-ms', 5000)),
};

if (CONF.logFile) keepLog(path.resolve(HERE, String(CONF.logFile)));

/** A small log file beside the console: at most two files of 1 MB. */
function keepLog(file) {
  for (const level of ['log', 'error']) {
    const plain = console[level].bind(console);
    console[level] = (...parts) => {
      plain(...parts);
      try {
        if (fs.existsSync(file) && fs.statSync(file).size > 1_000_000) fs.renameSync(file, `${file}.1`);
        fs.appendFileSync(file, `${new Date().toISOString()} ${parts.join(' ')}\n`);
      } catch { /* a full disk must not stop the scale */ }
    };
  }
}

if (!CONF.serial && !CONF.tcp && !CONF.demo) {
  console.error('Give one source: --serial COM3 | --tcp host:port | --demo   (--help for more)');
  process.exit(1);
}

/** The latest accepted reading, and how many times the current value has repeated. */
const state = { weight: null, raw: '', at: null, repeats: 0, candidate: null, source: CONF.demo ? 'demo' : CONF.serial ? 'serial' : 'tcp' };

/** Feed one line from the indicator. Keeps the value only once it has settled. */
export function feed(line) {
  const text = String(line).trim();
  if (!text) return;
  const m = CONF.pattern.exec(text);
  if (!m) return;
  const value = Math.round(Number(m[1] ?? m[0]) * (CONF.scale || 1) * 100) / 100;
  if (!Number.isFinite(value)) return;

  if (state.candidate !== null && Math.abs(value - state.candidate) < 0.005) {
    state.repeats += 1;
  } else {
    state.candidate = value;
    state.repeats = 1;
    // the scale is moving: the last settled figure no longer describes what is on it
    state.at = null;
  }
  if (state.repeats >= CONF.stableReads) {
    state.weight = value;
    state.raw = text;
    state.at = new Date().toISOString();
  }
}

const fresh = () => state.at !== null && Date.now() - Date.parse(state.at) <= CONF.staleMs;

// ---------------------------------------------------------------- sources
function startSerial() {
  import('serialport')
    .then(({ SerialPort, ReadlineParser }) => {
      const port = new SerialPort({ path: CONF.serial, baudRate: CONF.baud });
      port.pipe(new ReadlineParser({ delimiter: '\r\n' })).on('data', feed);
      port.on('error', (e) => console.error('[serial]', e.message));
      console.log(`[agent] reading ${CONF.serial} at ${CONF.baud} baud`);
    })
    .catch(() => {
      console.error('[agent] the `serialport` package is missing. Run:  npm install  in tools/weighbridge-agent');
      process.exit(1);
    });
}

function startTcp() {
  const [host, p] = String(CONF.tcp).split(':');
  const connect = () => {
    const sock = net.createConnection({ host, port: Number(p) }, () => console.log(`[agent] reading ${CONF.tcp}`));
    let buf = '';
    sock.setEncoding('utf8');
    sock.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      lines.forEach(feed);
    });
    // an indicator that drops the link should not take the agent down with it
    sock.on('error', (e) => console.error('[tcp]', e.message));
    sock.on('close', () => setTimeout(connect, 2000));
  };
  connect();
}

function startDemo() {
  // A settling lorry: the value wanders for a moment after the load changes, then
  // holds - so the stability rule can be seen doing its job. The wobble is timed,
  // not tied to `repeats`, or it could never settle and no weight would ever pass.
  let target = 12040;
  let sinceChange = 99;
  setInterval(() => {
    if (Math.random() < 0.02) {
      target = Math.round(3000 + Math.random() * 12000);
      sinceChange = 0;
    }
    sinceChange += 1;
    const noise = sinceChange < 6 ? (Math.random() - 0.5) * 40 : 0;
    feed(`+${String(Math.round(target + noise)).padStart(7, '0')} kg`);
  }, 250);
  console.log('[agent] demo source: no hardware, values are invented');
}

// ---------------------------------------------------------------- cameras
/** user:pass@ in the address is taken out and sent as a login; %40 stands for @. */
function cameraAddress(target) {
  const url = new URL(target);
  const user = decodeURIComponent(url.username);
  const pass = decodeURIComponent(url.password);
  url.username = '';
  url.password = '';
  return { url, user, pass };
}

const md5 = (x) => createHash('md5').update(x).digest('hex');

/** The answer to a camera's Digest challenge (RFC 7616, MD5), which most Indian IP cameras ask for. */
function digestHeader(challenge, { url, user, pass }) {
  const part = (name) => new RegExp(`${name}="?([^",]+)"?`, 'i').exec(challenge)?.[1] ?? '';
  const realm = part('realm');
  const nonce = part('nonce');
  const uri = url.pathname + url.search;
  const qop = part('qop') ? 'auth' : '';
  const nc = '00000001';
  const cnonce = randomBytes(8).toString('hex');
  const ha1 = md5(`${user}:${realm}:${pass}`);
  const ha2 = md5(`GET:${uri}`);
  const response = md5(qop ? `${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}` : `${ha1}:${nonce}:${ha2}`);
  const opaque = part('opaque');
  return `Digest username="${user}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}"`
    + (qop ? `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : '') + (opaque ? `, opaque="${opaque}"` : '');
}

/** One still from a camera. Most IP cameras expose a plain JPEG snapshot URL. */
async function grabSnapshot(target) {
  const camera = cameraAddress(target);
  const signal = AbortSignal.timeout(CONF.snapshotTimeoutMs);
  const get = (authorization) => fetch(camera.url, { signal, headers: authorization ? { authorization } : {} });
  const basic = camera.user ? `Basic ${Buffer.from(`${camera.user}:${camera.pass}`).toString('base64')}` : '';
  let res;
  try {
    res = await get('');
    const challenge = res.headers.get('www-authenticate') || '';
    if (res.status === 401 && camera.user) res = await get(/^digest/i.test(challenge) ? digestHeader(challenge, camera) : basic);
  } catch (e) {
    // say which it was: a camera that is off answers differently from one that
    // accepts the connection and then goes quiet
    throw new Error(e?.name === 'TimeoutError' ? 'did not respond in time' : 'could not be reached');
  }
  if (!res.ok) throw new Error(res.status === 401 ? 'refused the login' : `HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('the camera sent an empty image');
  return { buf, type: res.headers.get('content-type') || 'image/jpeg' };
}

// ---------------------------------------------------------------- requests
const json = (status, body) => ({ status, type: 'application/json', body: Buffer.from(JSON.stringify(body)) });

/** What the agent answers, whether asked over its own port or down the server link. */
async function answer(url) {
  if (url === '/health') return json(200, { ok: true, source: state.source, lastAt: state.at, fresh: fresh() });
  if (url === '/cameras') return json(200, { count: CONF.cameras.length });
  if (url.startsWith('/snapshot/')) {
    const n = Number(url.slice('/snapshot/'.length));
    const target = CONF.cameras[n - 1];
    if (!target) return json(404, { error: `no camera ${n} is configured on this agent` });
    try {
      const { buf, type } = await grabSnapshot(target);
      return { status: 200, type, body: buf };
    } catch (e) {
      return json(502, { error: `camera ${n}: ${e.message}` });
    }
  }
  if (url === '/reading') {
    if (state.weight === null) return json(503, { error: 'no reading from the indicator yet' });
    if (!state.at) return json(503, { error: 'the scale has not settled yet' });
    if (!fresh()) return json(503, { error: `no reading for over ${CONF.staleMs} ms; check the indicator` });
    return json(200, { weight: state.weight, stable: true, at: state.at, raw: state.raw, simulated: state.source === 'demo' || CONF.markSimulated });
  }
  return json(404, { error: 'use /reading or /health' });
}

const onRequest = async (req, res) => {
  const out = await answer((req.url || '').split('?')[0]);
  res.writeHead(out.status, { 'content-type': out.type, 'content-length': out.body.length, 'cache-control': 'no-store' });
  res.end(out.body);
};

/** Half a key pair means https was meant and would not have happened: stop. */
if (Boolean(CONF.tlsKey) !== Boolean(CONF.tlsCert)) {
  console.error('[agent] --tls-key and --tls-cert go together; give both or neither.');
  process.exit(1);
}
const server = CONF.tlsKey
  ? https.createServer({ key: fs.readFileSync(CONF.tlsKey), cert: fs.readFileSync(CONF.tlsCert), minVersion: 'TLSv1.2' }, onRequest)
  : http.createServer(onRequest);

// ---------------------------------------------------------------- link to the WMS server
function connectToServer(key) {
  const target = new URL('/api/weighbridge/agent', String(CONF.server));
  const wsKey = randomBytes(16).toString('base64');
  let done = false;
  const again = (why) => {
    if (done) return;
    done = true;
    console.error(`[agent] server link lost (${why}); trying again in 5 s`);
    setTimeout(() => connectToServer(key), 5000);
  };
  const options = {
    headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': wsKey, 'x-agent-key': key },
  };
  // An office certificate is signed by nobody a PC has heard of, so name it
  // here. There is no switch to skip the check: an agent that accepts any
  // certificate is an agent whose weights anyone on the network can rewrite.
  if (target.protocol === 'https:' && CONF.caFile) options.ca = fs.readFileSync(CONF.caFile);
  const req = (target.protocol === 'https:' ? https : http).request(target, options);
  req.on('upgrade', (res, socket, head) => {
    if (res.headers['sec-websocket-accept'] !== acceptKey(wsKey)) { socket.destroy(); return again('wrong answer'); }
    console.log(`[agent] connected to ${target.origin}`);
    // the server pings every 10 s; silence for 30 means the link is dead
    socket.setTimeout(30_000, () => socket.destroy());
    const feedLink = reader((op, data) => {
      if (op === OP.PING) return socket.write(frame(OP.PONG, data, true));
      if (op === OP.CLOSE) return socket.destroy();
      if (op !== OP.TEXT) return undefined;
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch { return undefined; }
      return answer(String(msg.path || '')).then((out) => {
        if (!socket.destroyed) socket.write(frame(OP.TEXT, JSON.stringify({ id: msg.id, status: out.status, type: out.type, body: out.body.toString('base64') }), true));
      });
    });
    socket.on('data', (chunk) => { if (!feedLink(chunk)) socket.destroy(); });
    if (head.length) feedLink(head);
    socket.on('error', () => {});
    socket.on('close', () => again('closed'));
    return undefined;
  });
  req.on('response', (res) => { res.resume(); again(res.statusCode === 401 ? 'the key was refused' : `HTTP ${res.statusCode}`); });
  req.on('error', (e) => again(e.code || e.message));
  req.end();
}

if (CONF.demo) startDemo();
else if (CONF.serial) startSerial();
else startTcp();

// with a server link the port is only for check.js on this PC
server.listen(CONF.port, CONF.server ? '127.0.0.1' : undefined, () => {
  console.log(`[agent] serving http://localhost:${CONF.port}/reading`);
  console.log(`[agent] cameras: ${CONF.cameras.length || 'none configured'}`);
});

if (CONF.server) {
  const key = CONF.key ? String(CONF.key) : CONF.keyFile ? fs.readFileSync(path.resolve(HERE, String(CONF.keyFile)), 'utf8').trim() : '';
  if (!key) {
    console.error('Give the key of this scale: --key-file key.txt (from `npm run agents -- add` on the server).');
    process.exit(1);
  }
  connectToServer(key);
}

const bye = () => { server.close(); process.exit(0); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
