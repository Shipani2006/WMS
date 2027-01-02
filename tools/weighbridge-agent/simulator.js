#!/usr/bin/env node
/**
 * A pretend weighbridge, for trying the app without hardware: a scale on a TCP
 * port and two cameras that ask for a Digest login (user "cam", password "p@ss").
 * Set the weight on the control page, http://localhost:8090
 *
 *   node simulator.js                 ports 4001 (scale), 8081 (cameras), 8090 (control)
 *   node simulator.js --shift 100     a second pretend godown on the same PC
 *
 * Then, one agent per scale (never --mark-simulated on a live PC):
 *   node agent.js --tcp 127.0.0.1:4001 --mark-simulated --server http://localhost:5100 --key-file key.txt \
 *     --cameras "http://cam:p%40ss@127.0.0.1:8081/1.jpg,http://cam:p%40ss@127.0.0.1:8081/2.jpg"
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const md5 = (x) => createHash('md5').update(x).digest('hex');
// a 1 x 1 JPEG, so a picture really arrives
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64');

export function startSimulator({ scalePort = 4001, cameraPort = 8081, controlPort = 8090, user = 'cam', pass = 'p@ss', weight = 12040 } = {}) {
  const state = { weight, moving: false, sending: true };
  const clients = new Set();

  const scale = net.createServer((sock) => { clients.add(sock); sock.on('error', () => {}); sock.on('close', () => clients.delete(sock)); });
  const timer = setInterval(() => {
    if (!state.sending) return; // a pulled cable
    const value = state.moving ? Math.round(state.weight + (Math.random() - 0.5) * 80) : state.weight;
    for (const c of clients) c.write(`+${String(value).padStart(7, '0')} kg\r\n`);
  }, 100);

  const cameras = http.createServer((req, res) => {
    const auth = req.headers.authorization || '';
    const part = (name) => new RegExp(`${name}="?([^",]+)"?`).exec(auth)?.[1] ?? '';
    const expected = md5(`${md5(`${user}:sim:${pass}`)}:abc123:${part('nc')}:${part('cnonce')}:auth:${md5(`GET:${req.url}`)}`);
    if (!auth.startsWith('Digest ') || part('response') !== expected) {
      res.writeHead(401, { 'www-authenticate': 'Digest realm="sim", nonce="abc123", qop="auth"' });
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    return res.end(JPEG);
  });

  const control = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.searchParams.has('weight')) state.weight = Number(url.searchParams.get('weight')) || 0;
    if (url.searchParams.has('moving')) state.moving = url.searchParams.get('moving') === '1';
    if (url.searchParams.has('cable')) state.sending = url.searchParams.get('cable') === '1';
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<h3>Pretend weighbridge</h3><form><input name="weight" type="number" value="${state.weight}"> kg <button>Set</button></form>
<p>Lorry ${state.moving ? 'moving' : 'still'}: <a href="?moving=${state.moving ? 0 : 1}">change</a></p>
<p>Scale cable ${state.sending ? 'in' : 'out'}: <a href="?cable=${state.sending ? 0 : 1}">change</a></p>`);
  });

  scale.listen(scalePort, '127.0.0.1');
  cameras.listen(cameraPort, '127.0.0.1');
  if (controlPort) control.listen(controlPort, '127.0.0.1');
  const stop = () => { clearInterval(timer); for (const c of clients) c.destroy(); scale.close(); cameras.close(); cameras.closeAllConnections(); control.close(); control.closeAllConnections(); };
  return { state, stop };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--shift');
  const shift = i === -1 ? 0 : Number(process.argv[i + 1]) || 0;
  startSimulator({ scalePort: 4001 + shift, cameraPort: 8081 + shift, controlPort: 8090 + shift });
  console.log(`[simulator] scale tcp://127.0.0.1:${4001 + shift}, cameras http://127.0.0.1:${8081 + shift}, control http://localhost:${8090 + shift}`);
}
