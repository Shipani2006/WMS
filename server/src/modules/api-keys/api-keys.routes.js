/** Managing API keys: administrators only. */
import { Router } from 'express';
import { ROLES } from '../../config/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as keys from './api-keys.service.js';

const router = Router();
router.use(authenticate, authorize(ROLES.ADMIN));
router.param('id', (_req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ success: false, message: 'Record not found.' })));

router.get('/', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await keys.listKeys() } })));
router.post('/', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, { status: 201, message: 'API key created. Copy it now: it is not shown again.', data: await keys.createKey(req.body, req) });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  await keys.revokeKey(Number(req.params.id), req);
  return sendSuccess(res, { message: 'API key revoked.' });
}));

export default router;
