/**
 * Loads server/.env and exposes a typed, validated config object.
 * The process stops with a clear message if a required variable is missing,
 * so a half-configured server never starts.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Always read server/.env, no matter which folder the command was started from.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const REQUIRED = ['DB_HOST', 'DB_USER', 'DB_NAME', 'JWT_SECRET'];
const missing = REQUIRED.filter((key) => !process.env[key] || !process.env[key].trim());

if (missing.length > 0) {
  console.error(
    `\n[config] Missing required environment variable(s): ${missing.join(', ')}\n` +
      '         Copy server/.env.example to server/.env and fill in the values.\n'
  );
  process.exit(1);
}

/** WEIGHBRIDGE_AGENTS is a JSON object of bridge name -> agent base URL. */
function parseAgents(raw) {
  if (!raw || !raw.trim()) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v).replace(/\/+$/, '')]));
  } catch (e) {
    console.error(`\n[config] WEIGHBRIDGE_AGENTS is not valid JSON (${e.message}); no agent will be used.\n`);
    return {};
  }
}

/** A path from .env, read against the server folder so the start folder never matters. */
const fromServer = (p) => (p && p.trim() ? path.resolve(__dirname, '../..', p.trim()) : '');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  db: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME,
  },

  /**
   * https. Give a key and a certificate and the API serves https itself; leave
   * them out and it serves plain http, which is what you want behind a reverse
   * proxy that holds the certificate instead. Paths are read against the server
   * folder. HTTPS_REDIRECT_PORT, when set, opens a second plain-http listener
   * that answers every request with a redirect to the https address, so an old
   * bookmark still lands in the right place; 0 turns it off.
   */
  https: {
    key: fromServer(process.env.HTTPS_KEY_FILE),
    cert: fromServer(process.env.HTTPS_CERT_FILE),
    ca: fromServer(process.env.HTTPS_CA_FILE),
    redirectPort: Number(process.env.HTTPS_REDIRECT_PORT) || 0,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },

  seed: {
    adminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@123',
  },

  /**
   * The weighbridge indicators. Each bridge has its own indicator, cabled to the
   * PC beside it, so this server cannot read them directly: a small agent runs on
   * that PC (tools/weighbridge-agent) and serves the live reading over HTTP.
   *
   *   WEIGHBRIDGE_AGENTS={"Weighment One":"http://10.0.0.21:9000"}
   *
   * A bridge with no agent falls back to a simulated reading, which is always
   * marked as such. Set WEIGHBRIDGE_ALLOW_SIMULATED=false in production so a
   * missing agent fails loudly instead of inventing a weight.
   */
  weighbridge: {
    agents: parseAgents(process.env.WEIGHBRIDGE_AGENTS),
    timeoutMs: Number(process.env.WEIGHBRIDGE_TIMEOUT_MS) || 4000,
    // unset: allowed while developing, refused in production
    allowSimulated: process.env.WEIGHBRIDGE_ALLOW_SIMULATED
      ? process.env.WEIGHBRIDGE_ALLOW_SIMULATED !== 'false'
      : process.env.NODE_ENV !== 'production',
    // Vehicle photos. The cameras are on the godown network, so the same agent
    // fetches them; these only say where the files land and how long shots of
    // an abandoned entry are kept.
    // relative to the server folder, not to wherever the process was started from
    photoDir: path.resolve(__dirname, '../..', process.env.WEIGHBRIDGE_PHOTO_DIR || 'storage/weighment-photos'),
    snapshotTimeoutMs: Number(process.env.WEIGHBRIDGE_SNAPSHOT_TIMEOUT_MS) || 5000,
    orphanHours: Number(process.env.WEIGHBRIDGE_PHOTO_ORPHAN_HOURS) || 24,
  },

  /**
   * Zoho Books. Sale orders are raised there, not in WMS, and pulled in on a
   * schedule. Credentials come from a Self Client in the Zoho API Console with
   * the read-only scope ZohoBooks.salesorders.READ, so nothing in Books can be
   * changed from here. apiDomain is region-specific: an Indian account is
   * https://www.zohoapis.in, not .com. With no client id the sync stays off.
   */
  zoho: {
    clientId: process.env.ZOHO_CLIENT_ID || '',
    clientSecret: process.env.ZOHO_CLIENT_SECRET || '',
    refreshToken: process.env.ZOHO_REFRESH_TOKEN || '',
    organizationId: process.env.ZOHO_ORGANIZATION_ID || '',
    apiDomain: (process.env.ZOHO_API_DOMAIN || 'https://www.zohoapis.in').replace(/\/+$/, ''),
    accountsDomain: (process.env.ZOHO_ACCOUNTS_DOMAIN || 'https://accounts.zoho.in').replace(/\/+$/, ''),
    timeoutMs: Number(process.env.ZOHO_TIMEOUT_MS) || 15000,
    // How often the sale orders are pulled. 0 turns the schedule off; the
    // Refresh endpoint still works.
    syncMinutes: Number(process.env.ZOHO_SYNC_MINUTES ?? 15),
    // Sending bills to Books writes there, so it stays off until asked for.
    postingEnabled: process.env.ZOHO_POSTING_ENABLED === 'true',
  },
};

export const isProduction = env.nodeEnv === 'production';

/** True when this process holds the certificate and serves https itself. */
export const isHttps = Boolean(env.https.key && env.https.cert);
