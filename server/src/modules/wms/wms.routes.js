import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as service from './wms.service.js';

const router = Router();
router.use(authenticate);

router.get('/options', asyncHandler(async (_req, res) =>
  sendSuccess(res, { message: 'WMS options.', data: await service.getOptions() })));

router.get('/weighbridge/reading', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighbridge reading.', data: service.readWeighbridge(String(req.query.bridge || ''), Number(req.query.below) || 0) })));

router.get('/weighments', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighments.', data: await service.listWeighments({ q: String(req.query.q || ''), kind: ['sale', 'net', 'gross'].includes(req.query.kind) ? req.query.kind : '' }) })));

router.get('/weighments/:id', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighment.', data: await service.getWeighment(Number(req.params.id)) })));

router.post('/weighments', asyncHandler(async (req, res) =>
  sendSuccess(res, { status: 201, message: 'Weighment saved.', data: await service.createWeighment(req.body || {}, req) })));

router.patch('/weighments/:id/dispatch', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Dispatch details saved.', data: await service.updateDispatch(Number(req.params.id), req.body || {}, req) })));

router.get('/sale-orders', asyncHandler(async (_req, res) =>
  sendSuccess(res, { message: 'Open sale orders.', data: await service.listSaleOrders() })));

router.patch('/weighments/:id/confirm', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Bill confirmed.', data: await service.confirmWeighment(Number(req.params.id), req) })));

router.delete('/weighments/:id', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighment deleted.', data: await service.deleteWeighment(Number(req.params.id), req) })));

export default router;
