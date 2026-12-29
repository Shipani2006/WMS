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
 * Point the API at it with, in server/.env:
 *     WEIGHBRIDGE_AGENTS={"Weighment One":"http://10.0.0.21:9000"}
 *
 * Run one agent per bridge, each on its own port.
 *
 *   node agent.js --serial COM3 --baud 9600 --port 9000
 *   node agent.js --tcp 10.0.0.50:4001 --port 9000
 *   node agent.js --demo --port 9000          (no hardware; for wiring the app up)
 *
 * Serial needs the `serialport` package; TCP and demo need nothing but Node.
 *
 * STABILITY: an indicator streams continuously and the number wobbles while the
 * lorry settles. A value counts as stable only after it repeats --stable-reads
 * times in a row, and /reading answers stable:false until then, so a weight is
 * never taken mid-settle.
 */
import http from 'node:http';
import net from 'node:net';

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
  staleMs: Number(flag('stale-ms', 10000)),
  // Most Indian indicators send a sign, digits and an optional unit. Override
  // with --pattern when yours differs; the first capture group is the number.
  pattern: new RegExp(String(flag('pattern', '([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?')), ''),
  // Comma-separated camera snapshot URLs, in order. The cameras share this PC's
  // network; the API usually cannot reach them, so it asks the agent instead.
  cameras: String(flag('cameras', '')).split(',').map((u) => u.trim()).filter(Boolean),
  snapshotTimeoutMs: Number(flag('snapshot-timeout-ms', 5000)),
};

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
  const value = Number(m[1]);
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

/** One still from a camera. Most IP cameras expose a plain JPEG snapshot URL. */
async function grabSnapshot(target) {
  let res;
  try {
    res = await fetch(target, { signal: AbortSignal.timeout(CONF.snapshotTimeoutMs) });
  } catch (e) {
    // say which it was: a camera that is off answers differently from one that
    // accepts the connection and then goes quiet
    throw new Error(e?.name === 'TimeoutError' ? 'did not respond in time' : 'could not be reached');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('the camera sent an empty image');
  return { buf, type: res.headers.get('content-type') || 'image/jpeg' };
}

// ---------------------------------------------------------------- http
const server = http.createServer((req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const url = (req.url || '').split('?')[0];

  if (url === '/health') {
    return send(200, { ok: true, source: state.source, lastAt: state.at, fresh: fresh() });
  }
  if (url === '/cameras') {
    return send(200, { count: CONF.cameras.length });
  }
  if (url.startsWith('/snapshot/')) {
    const n = Number(url.slice('/snapshot/'.length));
    const target = CONF.cameras[n - 1];
    if (!target) return send(404, { error: `no camera ${n} is configured on this agent` });
    return grabSnapshot(target)
      .then(({ buf, type }) => {
        res.writeHead(200, { 'content-type': type, 'content-length': buf.length, 'cache-control': 'no-store' });
        res.end(buf);
      })
      .catch((e) => send(502, { error: `camera ${n}: ${e.message}` }));
  }
  if (url === '/reading') {
    if (state.weight === null) return send(503, { error: 'no reading from the indicator yet' });
    if (!fresh()) return send(503, { error: `no reading for over ${CONF.staleMs} ms; check the indicator` });
    return send(200, { weight: state.weight, stable: true, at: state.at, raw: state.raw, simulated: state.source === 'demo' });
  }
  return send(404, { error: 'use /reading or /health' });
});

if (CONF.demo) startDemo();
else if (CONF.serial) startSerial();
else startTcp();

server.listen(CONF.port, () => {
  console.log(`[agent] serving http://localhost:${CONF.port}/reading`);
  console.log(`[agent] cameras: ${CONF.cameras.length || 'none configured'}`);
});

const bye = () => { server.close(); process.exit(0); };
process.on('SIGINT', bye);
process.on('SIGTERM', bye);
