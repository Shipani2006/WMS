/**
 * WMS Trans API (/api/wms-trans). Every screen of WMS Trans adds its routes here.
 *   Setting > WMS Configuration   GET/PUT/DELETE /api/wms-trans/configuration
 */
import { Router } from 'express';
import { ROLES } from '../../config/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as configuration from './configuration.service.js';

const router = Router();
router.use(authenticate);

// ---- Setting > WMS Configuration -------------------------------------------
router.get('/configuration', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await configuration.listMachines() } })));
router.put('/configuration/:id', authorize(ROLES.ADMIN, ROLES.HEAD), asyncHandler(async (req, res) => sendSuccess(res, { message: 'Machine updated.', data: { item: await configuration.updateMachine(req, req.params.id, req.body) } })));
router.delete('/configuration/:id', authorize(ROLES.ADMIN, ROLES.HEAD), asyncHandler(async (req, res) => {
  await configuration.deleteMachine(req, req.params.id);
  return sendSuccess(res, { message: 'Machine deleted.' });
}));

export default router;
