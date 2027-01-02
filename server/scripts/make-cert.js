#!/usr/bin/env node
/**
 * Makes a self-signed certificate for an office network, where there is no
 * public name for Let's Encrypt to answer for.
 *
 *   npm run cert:make                       # for this PC's name and its LAN addresses
 *   npm run cert:make -- --host wms.local --host 192.168.1.5
 *   npm run cert:make -- --days 825 --out certs
 *
 * It writes certs/server.key and certs/server.crt and prints the two lines to
 * paste into server/.env. Browsers will warn about a self-signed certificate
 * until server.crt is installed as a trusted root on each PC; the README says
 * how. That warning is the only thing a public certificate would buy you -
 * the traffic is encrypted either way.
 *
 * Needs openssl, which comes with Git for Windows (C:\Program Files\Git\usr\bin).
 */
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, '..');

const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const all = (name) => args.reduce((acc, a, i) => (a === `--${name}` && args[i + 1] ? [...acc, args[i + 1]] : acc), []);

const OUT = path.resolve(SERVER, flag('out', 'certs'));
const DAYS = Number(flag('days', 825)) || 825;

/** Every name and address the server will be reached by must be in the certificate. */
function subjectNames() {
  const given = all('host');
  if (given.length > 0) return given;
  const names = new Set(['localhost', os.hostname().toLowerCase(), '127.0.0.1', '::1']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const nic of list || []) if (!nic.internal && nic.family === 'IPv4') names.add(nic.address);
  }
  return [...names];
}

function openssl() {
  for (const candidate of ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', '/usr/bin/openssl']) {
    try {
      execFileSync(candidate, ['version'], { stdio: 'ignore' });
      return candidate;
    } catch { /* try the next one */ }
  }
  console.error(
    '\n[cert] openssl was not found.\n' +
      '       It ships with Git for Windows; install that, or add openssl to PATH.\n'
  );
  return process.exit(1);
}

const isIp = (h) => /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':');

function main() {
  const bin = openssl();
  const hosts = subjectNames();
  const cn = hosts.find((h) => !isIp(h)) || hosts[0];

  fs.mkdirSync(OUT, { recursive: true });
  const keyFile = path.join(OUT, 'server.key');
  const crtFile = path.join(OUT, 'server.crt');
  const cfgFile = path.join(OUT, 'openssl.cnf');

  const alt = hosts.map((h, i) => `${isIp(h) ? 'IP' : 'DNS'}.${i + 1} = ${h}`).join('\n');
  fs.writeFileSync(cfgFile, `[req]
distinguished_name = dn
x509_extensions = ext
prompt = no

[dn]
CN = ${cn}
O = Claritas Recyclers Private Limited

[ext]
subjectAltName = @alt
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt]
${alt}
`);

  execFileSync(bin, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyFile, '-out', crtFile, '-days', String(DAYS), '-sha256', '-config', cfgFile],
  { stdio: ['ignore', 'ignore', 'inherit'] });

  // the private key must not be readable by everyone who can log in to this PC
  try {
    if (process.platform === 'win32') execSync(`icacls "${keyFile}" /inheritance:r /grant:r "%USERNAME%:R" "SYSTEM:R" "Administrators:R"`, { stdio: 'ignore' });
    else fs.chmodSync(keyFile, 0o600);
  } catch { console.error('[cert] could not tighten the key file permissions; do it by hand.'); }

  const rel = (f) => path.relative(SERVER, f).split(path.sep).join('/');
  console.log(`\n[cert] written, good for ${DAYS} days:`);
  console.log(`       ${keyFile}`);
  console.log(`       ${crtFile}`);
  console.log(`\n[cert] names in the certificate: ${hosts.join(', ')}`);
  console.log('\n[cert] put these two lines in server/.env:\n');
  console.log(`HTTPS_KEY_FILE=${rel(keyFile)}`);
  console.log(`HTTPS_CERT_FILE=${rel(crtFile)}`);
  console.log(`\n[cert] then set CLIENT_URL to the https address, and on every PC that opens WMS`);
  console.log(`       install ${rel(crtFile)} as a trusted root so the browser stops warning.`);
  console.log(`[cert] the weighbridge agents need the same file: pass --ca-file <path to server.crt>.\n`);
}

main();
