/**
 * WMS Trans API (/api/wms-trans). Every screen of WMS Trans adds its routes here.
 *   Setting > WMS Configuration   GET/PUT/DELETE /api/wms-trans/configuration
 *   Masters > Group Master        GET/POST/PUT/DELETE /api/wms-trans/groups
 *   Setting > User Master         GET/POST/PUT/DELETE /api/wms-trans/user-master, GET /api/wms-trans/locations
 */
import { Router } from 'express';
import { ROLES } from '../../config/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as configuration from './configuration.service.js';
import * as userMaster from './user-master.service.js';
import * as groupMaster from './group-master.service.js';

const router = Router();
router.use(authenticate);

// ---- Setting > WMS Configuration -------------------------------------------
router.get('/configuration', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await configuration.listMachines() } })));
router.put('/configuration/:id', authorize(ROLES.ADMIN, ROLES.HEAD), asyncHandler(async (req, res) => sendSuccess(res, { message: 'Machine updated.', data: { item: await configuration.updateMachine(req, req.params.id, req.body) } })));
router.delete('/configuration/:id', authorize(ROLES.ADMIN, ROLES.HEAD), asyncHandler(async (req, res) => {
  await configuration.deleteMachine(req, req.params.id);
  return sendSuccess(res, { message: 'Machine deleted.' });
}));

// ---- Setting > User Master (Administrator and Head office only: it lists every user) ----------
router.get('/locations', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await userMaster.listLocations() } })));
router.use('/user-master', authorize(ROLES.ADMIN, ROLES.HEAD));
router.get('/user-master', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await userMaster.listUsers() } })));
router.post('/user-master', asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'User created.', data: { item: await userMaster.createUser(req, req.body) } })));
router.put('/user-master/:id', asyncHandler(async (req, res) => sendSuccess(res, { message: 'User updated.', data: { item: await userMaster.updateUser(req, req.params.id, req.body) } })));
router.delete('/user-master/:id', asyncHandler(async (req, res) => {
  await userMaster.deleteUser(req, req.params.id);
  return sendSuccess(res, { message: 'User deleted.' });
}));

// ---- Masters > Group Master (everyone can read; Administrator and Head office can change) ------
const canChange = authorize(ROLES.ADMIN, ROLES.HEAD);
router.get('/groups', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await groupMaster.listGroups() } })));
router.post('/groups', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Group created.', data: { item: await groupMaster.createGroup(req, req.body) } })));
router.put('/groups/:id', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Group updated.', data: { item: await groupMaster.updateGroup(req, req.params.id, req.body) } })));
router.delete('/groups/:id', canChange, asyncHandler(async (req, res) => {
  await groupMaster.deleteGroup(req, req.params.id);
  return sendSuccess(res, { message: 'Group deleted.' });
}));

export default router;
