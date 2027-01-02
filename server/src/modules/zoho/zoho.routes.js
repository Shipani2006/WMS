/** Zoho Books sale order sync: see how it is going, or pull now. */
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import * as service from './zoho.service.js';
import * as posting from './zoho.posting.service.js';

const router = Router();
router.use(authenticate);

// What the last few pulls did, and what they passed over.
router.get('/status', authorize('admin', 'head', 'supervisor'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Zoho sync status.', data: await service.status(req.query) })));

// Pull now, without waiting for the schedule.
router.post('/sync', authorize('admin', 'head'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Sale orders pulled from Zoho Books.', data: await service.sync({ trigger: `${req.user?.username || 'user'} (manual)` }) })));

// Bills going to Books: the admin only, one bill at a time.
router.get('/postings', authorize('admin'), asyncHandler(async (_req, res) =>
  sendSuccess(res, { message: 'Bills to post.', data: { ...posting.status(), rows: await posting.pending() } })));
router.get('/postings/:id', authorize('admin'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Preview.', data: await posting.preview(Number(req.params.id) || 0) })));
router.post('/postings/:id', authorize('admin'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Posted to Zoho Books.', data: await posting.post(Number(req.params.id) || 0, req) })));

export default router;
