/**
 * Express app: global middleware + route registration.
 * To add a module: create src/modules/<name>/<name>.routes.js and register it below.
 */
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env, isProduction } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import auditLogRoutes from './modules/audit-logs/audit-logs.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import healthRoutes from './modules/health/health.routes.js';
import wmsRoutes from './modules/wms/wms.routes.js';
import wmsTransRoutes from './modules/wms-trans/wms-trans.routes.js';

const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v);
}
app.use(helmet());
app.use(cors({ origin: env.clientUrl }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(isProduction ? 'combined' : 'dev'));

// ---- Routes ---------------------------------------------------------------
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/wms-trans', wmsTransRoutes); // WMS Trans
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/wms', wmsRoutes);

// ---- Errors (keep last) ---------------------------------------------------
app.use(notFound);
app.use(errorHandler);

export default app;
