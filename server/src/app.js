/**
 * Express app: global middleware + route registration.
 * To add a module: create src/modules/<name>/<name>.routes.js and register it below.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { AppError } from './utils/AppError.js';
import helmet from 'helmet';
import morgan from 'morgan';
import { env, isHttps, isProduction } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import auditLogRoutes from './modules/audit-logs/audit-logs.routes.js';
import apiKeyRoutes from './modules/api-keys/api-keys.routes.js';
import externalRoutes from './modules/api-keys/external.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import healthRoutes from './modules/health/health.routes.js';
import wmsRoutes from './modules/wms/wms.routes.js';
import zohoRoutes from './modules/zoho/zoho.routes.js';
import wmsTransRoutes from './modules/wms-trans/wms-trans.routes.js';
import v1Routes from './modules/v1/v1.routes.js';

const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
}
// upgrade-insecure-requests would break an office install opened over plain http://,
// so it is only asked for once this server, or the proxy in front of it, holds a
// certificate. HSTS is left on either way: a browser ignores it on a plain-http
// answer, so it costs nothing there and is in place the moment https is.
const overTls = isHttps || process.env.TRUST_PROXY === 'true' || Boolean(process.env.TRUST_PROXY && isProduction);
app.use(helmet({
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: overTls ? [] : null, imgSrc: ["'self'", 'data:', 'blob:'] } },
  strictTransportSecurity: { maxAge: 15_552_000, includeSubDomains: true },
}));
app.use(cors({ origin: env.clientUrl }));
app.use(express.json({ limit: '1mb' }));
// every list of material lines is a list of objects; anything else is refused here, not deep inside a service
app.use((req, _res, next) => {
  const items = req.body?.items;
  const bad = Array.isArray(items) && items.some((x) => x === null || typeof x !== 'object');
  return next(bad ? new AppError('Each material line must be filled in.', 400) : undefined);
});
app.use(morgan(isProduction ? 'combined' : 'dev'));

// ---- Routes ---------------------------------------------------------------
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/wms-trans', wmsTransRoutes); // WMS Trans
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/wms', wmsRoutes);
app.use('/api/api-keys', apiKeyRoutes); // administrators: keys for other applications
app.use('/api/external/v1', externalRoutes); // read-only, with an API key
app.use('/api/zoho', zohoRoutes); // Zoho Books: sale orders pulled in on a schedule
// The door another application of ours comes in by: API key, not a person's session.
// Kept apart from /api/wms so our own screens can change without breaking theirs.
app.use('/api/v1', v1Routes);

// ---- The built app (production): `npm run build`, then this server also serves the pages --------
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (isProduction && fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, { index: false }));
  app.get(/^(?!\/api(\/|$)).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// ---- Errors (keep last) ---------------------------------------------------
app.use(notFound);
app.use(errorHandler);

export default app;
