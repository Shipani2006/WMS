/**
 * Entry point: checks the database connection, then starts listening.
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { X509Certificate } from 'node:crypto';
import app from './app.js';
import { env, isHttps } from './config/env.js';
import { pool, testConnection } from './config/db.js';
import { startZohoSchedule, stopZohoSchedule } from './modules/zoho/zoho.scheduler.js';
import { attachAgentHub } from './modules/wms/agent-hub.service.js';
import { sweepOrphans } from './modules/wms/weighment-photos.service.js';

/**
 * Builds the listener. With a key and a certificate in .env this process serves
 * https itself; with neither it serves plain http, which is right behind a
 * reverse proxy that holds the certificate. Half a pair is a mistake worth
 * stopping for: starting on plain http when https was meant is exactly the
 * quiet failure that puts passwords on the wire.
 */
function listener() {
  const { key, cert, ca } = env.https;
  if (!key && !cert) return { server: http.createServer(app), scheme: 'http' };
  if (!key || !cert) {
    console.error(
      '\n[https] HTTPS_KEY_FILE and HTTPS_CERT_FILE go together; only one is set.\n' +
        '        Set both, or neither to serve plain http.\n'
    );
    process.exit(1);
  }
  const missing = [key, cert, ca].filter(Boolean).filter((f) => !fs.existsSync(f));
  if (missing.length > 0) {
    console.error(
      `\n[https] Certificate file(s) not found:\n${missing.map((f) => `        ${f}`).join('\n')}\n` +
        '        Run "npm run cert:make" to make a self-signed pair for an office network.\n'
    );
    process.exit(1);
  }
  const options = { key: fs.readFileSync(key), cert: fs.readFileSync(cert), minVersion: 'TLSv1.2' };
  if (ca) options.ca = fs.readFileSync(ca);
  warnIfExpiring(options.cert);
  return { server: https.createServer(options, app), scheme: 'https' };
}

/** A certificate that quietly runs out takes the weighbridges down with it. */
function warnIfExpiring(pem) {
  try {
    const x = new X509Certificate(pem);
    const days = Math.floor((Date.parse(x.validTo) - Date.now()) / 86_400_000);
    if (days < 0) console.error(`[https] WARNING: the certificate expired ${-days} day(s) ago (${x.validTo}).`);
    else if (days <= 30) console.error(`[https] WARNING: the certificate expires in ${days} day(s) (${x.validTo}).`);
    else console.log(`[https] certificate for ${x.subject.replace(/\n/g, ' ')} is good until ${x.validTo}`);
  } catch (e) {
    console.error(`[https] could not read the certificate: ${e.message}`);
  }
}

/** A plain-http listener that only ever says "the address is https now". */
function startRedirect(port) {
  if (!port || !isHttps) return () => {};
  const srv = http.createServer((req, res) => {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    const to = `https://${host}${env.port === 443 ? '' : `:${env.port}`}${req.url}`;
    res.writeHead(308, { location: to, 'content-type': 'text/plain' });
    res.end(`Use ${to}\n`);
  });
  srv.listen(port, () => console.log(`[api] plain http on ${port} redirects to https`));
  srv.on('error', (e) => console.error(`[api] the redirect listener could not start on ${port}: ${e.message}`));
  return () => srv.close();
}

async function start() {
  try {
    await testConnection();
    console.log(`[db] Connected to MySQL at ${env.db.host}:${env.db.port}/${env.db.name}`);
  } catch (error) {
    console.error(
      `\n[db] Could not connect to MySQL at ${env.db.host}:${env.db.port}/${env.db.name}\n` +
        `     ${error.code || ''} ${error.message}\n` +
        '     Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME in server/.env,\n' +
        '     and run "npm run db:setup" if the database has not been created yet.\n'
    );
    process.exit(1);
  }

  const { server, scheme } = listener();
  server.listen(env.port, () => {
    console.log(`[api] Claritas Transport API listening on ${scheme}://localhost:${env.port}`);
    // Sale orders are raised in Zoho Books, not here, and pulled in on a timer.
    startZohoSchedule();
    // photos of entries that were never saved are removed after the keep window
    const sweep = () => sweepOrphans(env.weighbridge.orphanHours).catch((e) => console.error(`[photos] sweep failed: ${e.message}`));
    sweep();
    setInterval(sweep, 3_600_000).unref();
  });

  const closeAgents = attachAgentHub(server);
  const closeRedirect = startRedirect(env.https.redirectPort);

  // Close cleanly on Ctrl+C / container stop.
  const shutdown = () => {
    stopZohoSchedule();
    closeAgents();
    closeRedirect();
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
