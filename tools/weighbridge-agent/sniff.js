#!/usr/bin/env node
/**
 * What is the indicator actually saying? Run this once, on the weighbridge PC,
 * before anything else. It opens the serial port and prints every byte the
 * indicator sends, as text and as hex, then tells you which --pattern and
 * --scale to give the agent.
 *
 *   node sniff.js                       # list the serial ports and stop
 *   node sniff.js --serial COM3         # listen at 9600 8N1
 *   node sniff.js --serial COM3 --baud 4800 --databits 7 --parity even
 *   node sniff.js --serial COM3 --seconds 20
 *
 * It only reads. It writes nothing to the indicator and nothing to the disk.
 */
const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = args[i + 1];
  return !next || next.startsWith('--') ? true : next;
};

let SerialPort;
try {
  ({ SerialPort } = await import('serialport'));
} catch {
  console.error('\nThe serialport package is not installed. In this folder run:\n\n    npm install\n');
  process.exit(1);
}

const PORT = flag('serial');
const SECONDS = Number(flag('seconds', 15));

if (!PORT || PORT === true) {
  const list = await SerialPort.list();
  if (list.length === 0) {
    console.log('\nNo serial ports on this PC.\n');
    console.log('If the indicator is on a USB-to-serial cable, Windows needs the');
    console.log('cable maker\'s driver (usually Prolific or FTDI) before a COM');
    console.log('port appears at all.\n');
    process.exit(1);
  }
  console.log('\nSerial ports on this PC:\n');
  for (const p of list) {
    // a Bluetooth port is not a cable; saying so here saves an hour of
    // listening to a port that no indicator is on
    const bt = /BTHENUM/i.test(p.pnpId || '') ? '   (Bluetooth, not a cable)' : '';
    console.log(`  ${p.path.padEnd(6)} ${(p.friendlyName || p.manufacturer || '').slice(0, 52)}${bt}`);
  }
  console.log('\nThen: node sniff.js --serial COM3\n');
  process.exit(0);
}

const options = {
  path: String(PORT),
  baudRate: Number(flag('baud', 9600)),
  dataBits: Number(flag('databits', 8)),
  stopBits: Number(flag('stopbits', 1)),
  parity: String(flag('parity', 'none')),
};

console.log(`\nListening on ${options.path} at ${options.baudRate} ${options.dataBits}${options.parity[0].toUpperCase()}${options.stopBits} for ${SECONDS}s.`);
console.log('Put a weight on the bridge, or just watch the zero reading.\n');

const port = new SerialPort(options, (err) => {
  if (!err) return;
  console.error(`\nCould not open ${options.path}: ${err.message}\n`);
  console.error('  - busy? the old WMS, or another copy of the agent, may hold it');
  console.error('  - wrong port? run node sniff.js with no --serial to list them\n');
  process.exit(1);
});

let bytes = 0;
let buffer = '';
const lines = [];
const show = (s) => s.replace(/\r/g, '\\r').replace(/\n/g, '\\n');

port.on('data', (chunk) => {
  bytes += chunk.length;
  if (bytes <= 256) process.stdout.write(`hex  ${chunk.toString('hex').replace(/(..)/g, '$1 ').trim()}\n`);
  buffer += chunk.toString('latin1');
  // indicators end a reading with CR, LF or both; split on either and keep
  // whatever tail has not been terminated yet
  const parts = buffer.split(/\r\n|\r|\n/);
  buffer = parts.pop();
  for (const part of parts) {
    if (!part) continue;
    lines.push(part);
    if (lines.length <= 40) console.log(`line "${show(part)}"`);
  }
});

port.on('error', (e) => console.error(`\nport error: ${e.message}`));

setTimeout(() => {
  port.close(() => {});
  console.log(`\n--- ${bytes} bytes, ${lines.length} lines in ${SECONDS}s ---\n`);

  if (bytes === 0) {
    console.log('The indicator sent nothing. One of these is true:');
    console.log('  - the baud rate is wrong          try --baud 4800, 19200, 2400');
    console.log('  - it prints only on demand        press PRINT on the indicator');
    console.log('  - the cable is not a data cable   or is in the wrong socket');
    console.log('  - it needs 7E1                    try --databits 7 --parity even\n');
    process.exit(1);
  }

  const printable = lines.join('').replace(/[^\x20-\x7e]/g, '').length / Math.max(1, lines.join('').length);
  if (printable < 0.8) {
    console.log('Most of that is not readable text, which almost always means the');
    console.log('baud rate is wrong. Try --baud 4800, then 19200, then 2400.\n');
    process.exit(1);
  }

  const DEFAULT = /([+-]?\d+(?:\.\d+)?)\s*(?:kg|KG)?/;
  const hits = lines.map((l) => l.match(DEFAULT)).filter(Boolean);
  if (hits.length >= lines.length * 0.6 && hits.length > 0) {
    const sample = [...new Set(hits.map((h) => h[1]))].slice(0, 6);
    console.log('The agent\'s default --pattern already reads these lines.');
    console.log(`Numbers it found: ${sample.join(', ')}`);
    console.log('\nCompare them with the indicator\'s own display:');
    console.log('  same number          -> no --pattern and no --scale needed');
    console.log('  10x too big          -> add --scale 0.1');
    console.log('  10x too small        -> add --scale 10');
    console.log('  a different number   -> the line holds more than one number;');
    console.log('                          paste these lines to whoever set this up');
    console.log('                          and they will write you a --pattern\n');
  } else {
    console.log('The default --pattern does NOT read these lines. The agent needs');
    console.log('a --pattern written for this indicator. Paste the lines above to');
    console.log('whoever set this up.\n');
  }

  console.log('Next, with the numbers confirmed:');
  console.log(`  node agent.js --serial ${options.path} --baud ${options.baudRate} --port 9000`);
  console.log('  node check.js\n');
}, SECONDS * 1000);
