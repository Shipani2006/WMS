import { Router } from 'express';
import { ROLES } from '../../config/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as svc from './wms.service.js';

const router = Router();
const { ADMIN, HEAD, SUPERVISOR, GODOWN } = ROLES;
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

router.use(authenticate, authorize(ADMIN, HEAD, SUPERVISOR, GODOWN));

router.get('/meta', asyncHandler(async (req, res) => ok(res, await svc.getMeta(req.user))));
router.get('/txns', asyncHandler(async (req, res) => ok(res, await svc.listTxns(req.user, req.query))));
router.post('/txns', asyncHandler(async (req, res) => ok(res, await svc.createTxn(req, req.body), 201)));
router.get('/txns/:id', asyncHandler(async (req, res) => ok(res, await svc.getTxn(req.user, req.params.id))));
router.post('/txns/:id/confirm', authorize(ADMIN, HEAD, SUPERVISOR), asyncHandler(async (req, res) => ok(res, await svc.setStatus(req, req.params.id, 'Confirmed'))));
router.post('/txns/:id/cancel', authorize(ADMIN, HEAD), asyncHandler(async (req, res) => ok(res, await svc.setStatus(req, req.params.id, 'Cancelled'))));
router.get('/stock', asyncHandler(async (req, res) => ok(res, await svc.stock(req.user, req.query.godownId))));
router.get('/reports/summary', asyncHandler(async (req, res) => ok(res, await svc.summary(req.user, req.query))));

export default router;
