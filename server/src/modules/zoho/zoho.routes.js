/** Zoho Books sale order sync: see how it is going, or pull now. */
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import * as service from './zoho.service.js';

const router = Router();
router.use(authenticate);

// What the last few pulls did, and what they passed over.
router.get('/status', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Zoho sync status.', data: await service.status(req.query) })));

// Pull now, without waiting for the schedule.
router.post('/sync', authorize('admin', 'head'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Sale orders pulled from Zoho Books.', data: await service.sync({ trigger: `${req.user?.username || 'user'} (manual)` }) })));

export default router;
