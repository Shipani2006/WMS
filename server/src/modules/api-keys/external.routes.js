/**
 * What another application can read, with its key in the "X-API-Key" header. GET only.
 *
 *   GET /api/external/v1/bills?from=2026-12-01&to=2026-12-31
 *   GET /api/external/v1/stock?asOf=2026-12-31
 */
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { date, istNow } from '../../utils/validate.js';
import { listBills } from '../wms-trans/bill-report.service.js';
import { looseReport, baleReport } from '../wms/stock.service.js';
import { findActiveKey } from './api-keys.service.js';

const PER_MINUTE = 60;
const used = new Map(); // key id -> { minute, count }

const router = Router();

router.use(asyncHandler(async (req, res, next) => {
  const key = await findActiveKey(req.get('x-api-key'));
  if (!key) throw new AppError('A valid API key is needed.', 401);
  const minute = Math.floor(Date.now() / 60_000);
  const hit = used.get(key.id)?.minute === minute ? used.get(key.id) : { minute, count: 0 };
  hit.count += 1;
  used.set(key.id, hit);
  if (hit.count > PER_MINUTE) throw new AppError('Too many requests. Try again in a minute.', 429);
  res.set('Cache-Control', 'no-store');
  req.apiKey = key;
  return next();
}));

// a key limited to one location cannot ask for another
const locationOf = (req) => req.apiKey.locationId || req.query.locationId || undefined;

router.get('/bills', asyncHandler(async (req, res) => {
  const data = await listBills({ from: req.query.from, to: req.query.to, locationId: locationOf(req) });
  return sendSuccess(res, { data });
}));

router.get('/stock', asyncHandler(async (req, res) => {
  const asOf = date(req.query.asOf, 'As-on date', { required: false }) || istNow().toISOString().slice(0, 10);
  const only = { asOf, locationIds: locationOf(req) };
  return sendSuccess(res, { data: { asOf, loose: await looseReport(only), bales: await baleReport(only) } });
}));

export default router;
