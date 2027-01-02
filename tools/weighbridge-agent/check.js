#!/usr/bin/env node
/**
 * Commissioning check. Run it on the weighbridge PC after wiring the indicator
 * and the cameras, and it says in plain words what works and what does not.
 *
 *   node check.js                       # checks the agent on this PC
 *   node check.js --agent http://10.0.0.21:9000
 *   node check.js --watch               # live weight, until Ctrl+C
 *
 * It only reads. It changes nothing and writes nothing.
 */
const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = args[i + 1];
  return !next || next.startsWith('--') ? true : next;
};

const AGENT = String(flag('agent', 'http://127.0.0.1:9000')).replace(/\/+$/, '');
const WATCH = Boolean(flag('watch', false));

const tick = (ok) => (ok ? '  OK  ' : ' FAIL ');
let problems = 0;
const say = (ok, line) => { if (!ok) problems += 1; console.log(tick(ok) + line); };

async function get(path, asBuffer = false) {
  const res = await fetch(AGENT + path, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    // the agent puts the real reason in the body; a bare status code would
    // leave whoever is commissioning the bridge with nothing to act on
    let why = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) why = body.error;
    } catch { /* not JSON; the status is all there is */ }
    throw new Error(why);
  }
  return asBuffer ? Buffer.from(await res.arrayBuffer()) : res.json();
}

async function liveWeight() {
  console.log('\nLive weight. Drive a vehicle on and off the bridge; the number');
  console.log('should follow it and settle. Press Ctrl+C to stop.\n');
  for (;;) {
    try {
      const r = await get('/reading');
      const age = ((Date.now() - new Date(r.at).getTime()) / 1000).toFixed(1);
      process.stdout.write(`\r  ${String(r.weight).padStart(9)} kg   ${age}s old   raw: ${String(r.raw || '').slice(0, 30).padEnd(30)}`);
    } catch (e) {
      process.stdout.write(`\r  waiting for a stable reading (${e.message})`.padEnd(70));
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

(async () => {
  console.log(`\nChecking the agent at ${AGENT}\n`);

  let health;
  try {
    health = await get('/health');
    say(true, `the agent is running, reading from: ${health.source}`);
  } catch (e) {
    say(false, `the agent did not answer (${e.message})`);
    console.log('\n      Start it on the weighbridge PC, then run this again.');
    console.log('      If it runs on another PC, pass --agent http://that-pc:9000\n');
    process.exit(1);
  }

  if (health.source === 'demo') {
    say(false, 'it is in DEMO mode: the weights are invented, not from the indicator');
    console.log('      Restart it with --serial COM3 (or --tcp host:port).');
  }

  // the indicator
  try {
    const a = await get('/reading');
    say(true, `the indicator is sending a weight: ${a.weight} kg`);
    console.log(`      raw line from the device: ${JSON.stringify(a.raw || '')}`);
    const age = Math.max(0, (Date.now() - new Date(a.at).getTime()) / 1000);
    say(age < 30, `the reading is fresh (${age.toFixed(1)} seconds old)`);

    await new Promise((r) => setTimeout(r, 1500));
    const b = await get('/reading');
    if (a.weight === b.weight) {
      console.log('      the weight held steady over 1.5s, as it should with nothing moving');
    } else {
      console.log(`      the weight moved (${a.weight} -> ${b.weight} kg); fine if something is on the bridge`);
    }
  } catch (e) {
    say(false, `no weight from the indicator (${e.message})`);
    console.log('      Check the cable, the COM port and the baud rate against the');
    console.log('      indicator manual, then watch the raw stream (see the README).');
  }

  // the cameras
  let count = 0;
  try {
    count = Number((await get('/cameras')).count) || 0;
  } catch { /* an older agent has no /cameras */ }

  if (count === 0) {
    say(false, 'no cameras are configured on this agent');
    console.log('      Add --cameras "http://cam1/snapshot,http://cam2/snapshot"');
  } else {
    say(true, `${count} camera(s) configured`);
    const seen = new Map();
    for (let n = 1; n <= count; n += 1) {
      try {
        const buf = await get(`/snapshot/${n}`, true);
        const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
        // a real snapshot is tens of kB; a few hundred bytes is an error page
        // or a placeholder frame, so say which of the two went wrong rather
        // than printing "a picture arrived" beside the word FAIL
        const tiny = buf.length <= 1000;
        const size = `${(buf.length / 1024).toFixed(1)} kB`;
        if (!jpeg) say(false, `camera ${n}: what came back is not a JPEG (${size}); the URL is probably a web page, not a snapshot`);
        else if (tiny) say(false, `camera ${n}: the JPEG is only ${size}, too small to be a real frame; check the camera's snapshot URL and resolution`);
        else say(true, `camera ${n}: a picture arrived (${size}, JPEG)`);
        const key = buf.length;
        if (seen.has(key)) console.log(`      note: camera ${n} looks identical to camera ${seen.get(key)}; are both URLs the same?`);
        else seen.set(key, n);
      } catch (e) {
        const why = String(e.message).replace(new RegExp(`^camera ${n}:\\s*`), '');
        say(false, `camera ${n}: ${why}`);
      }
    }
  }

  console.log(problems === 0
    ? '\nEverything checked out. The app will get real weights and real photos.\n'
    : `\n${problems} problem(s) above. Fix those, then run this again.\n`);

  if (WATCH) await liveWeight();
  process.exit(problems ? 1 : 0);
})();
