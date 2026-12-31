/**
 * WMS Trans API (/api/wms-trans). Every screen of WMS Trans adds its routes here.
 *   Setting > WMS Configuration   GET/PUT/DELETE /api/wms-trans/configuration
 *   Masters > Group Master        GET/POST/PUT/DELETE /api/wms-trans/groups
 *   Masters > Business Partner    GET/POST/PUT/DELETE /api/wms-trans/business-partners (the GET is paged: ?page&pageSize&search&sort&dir)
 *   Masters > NetEntry Mapping    GET/POST/DELETE /api/wms-trans/net-entry-items
 *   Masters > Bale User Mapping   GET/POST/PUT/DELETE /api/wms-trans/bale-users
 *   Masters > Group Item Mapping  GET/POST/PUT/DELETE /api/wms-trans/group-items, GET /api/wms-trans/items
 *   Setting > User Master         GET/POST/PUT/DELETE /api/wms-trans/user-master, GET /api/wms-trans/locations
 */
import express, { Router } from 'express';
import { LOCATION_CODES } from '../wms/wms.service.js';
import { ROLES } from '../../config/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as configuration from './configuration.service.js';
import * as userMaster from './user-master.service.js';
import * as groupMaster from './group-master.service.js';
import * as groupItem from './group-item.service.js';
import * as baleUser from './bale-user.service.js';
import * as netEntry from './net-entry.service.js';
import * as businessPartner from './business-partner.service.js';
import * as refresh from './refresh.service.js';
import * as materialRate from './material-rate.service.js';
import * as bills from './bill.service.js';
import * as billReport from './bill-report.service.js';
import * as baleReport from './bale-report.service.js';
import * as more from './more-reports.service.js';
import * as dashboard from './dashboard.service.js';

const router = Router();
router.use(authenticate);
// WMS Trans and the dashboard are office work: the godown person only has the weighbridge (/api/wms).
router.use(authorize(ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR));
// A person from User Master works at one location: every report and the dashboard are limited to it.
router.use((req, _res, next) => { if (req.user?.scopeLocation) req.query.locationId = String(req.user.scopeLocation); next(); });
// Every :id in this module is a number; anything else is simply not found (not a database error).
router.param('id', (_req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ success: false, message: 'Record not found.' })));

// ---- Dashboard (every role)
router.get('/dashboard', asyncHandler(async (req, res) => {
  const data = await dashboard.getDashboard(req.query); // a location user's locationId is already forced above
  // van profit / loss is not for the entry-only (godown) role
  if (req.user.role === ROLES.GODOWN) data.van = { openOrders: data.van.openOrders, draftSheets: data.van.draftSheets, profit: null };
  return sendSuccess(res, { data });
}));

// ---- Setting > WMS Configuration -------------------------------------------
router.get('/configuration', authorize(ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR), asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await configuration.listMachines() } })));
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
// The vendor-wise purchase register covers every location: supervisors and above only.
const canSeePurchases = authorize(ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR);
router.get('/groups', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await groupMaster.listGroups() } })));
router.post('/groups', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Group created.', data: { item: await groupMaster.createGroup(req, req.body) } })));
router.put('/groups/:id', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Group updated.', data: { item: await groupMaster.updateGroup(req, req.params.id, req.body) } })));
router.delete('/groups/:id', canChange, asyncHandler(async (req, res) => {
  await groupMaster.deleteGroup(req, req.params.id);
  return sendSuccess(res, { message: 'Group deleted.' });
}));

// ---- Masters > Group Item Mapping (everyone can read; Administrator and Head office can change) ---
router.get('/items', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await groupItem.listItems() } })));
router.get('/group-items', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await groupItem.listMappings() } })));
router.post('/group-items', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Mapping created.', data: { item: await groupItem.createMapping(req, req.body) } })));
router.put('/group-items/:id', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Mapping updated.', data: { item: await groupItem.updateMapping(req, req.params.id, req.body) } })));
router.delete('/group-items/:id', canChange, asyncHandler(async (req, res) => {
  await groupItem.deleteMapping(req, req.params.id);
  return sendSuccess(res, { message: 'Mapping deleted.' });
}));

// ---- Masters > Bale User Mapping (everyone can read; Administrator and Head office can change) ---
router.get('/bale-users', asyncHandler(async (req, res) => sendSuccess(res, { data: { items: await baleUser.listBaleUsers(req.user.scopeLocation) } })));
router.post('/bale-users', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Bale user added.', data: { item: await baleUser.createBaleUser(req, req.body) } })));
router.put('/bale-users/:id', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Bale user updated.', data: { item: await baleUser.updateBaleUser(req, req.params.id, req.body) } })));
router.delete('/bale-users/:id', canChange, asyncHandler(async (req, res) => {
  await baleUser.deleteBaleUser(req, req.params.id);
  return sendSuccess(res, { message: 'Bale user deleted.' });
}));

// ---- Masters > NetEntry Mapping (everyone can read; Administrator and Head office can change) ----
router.get('/net-entry-items', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await netEntry.listNetEntryItems() } })));
router.post('/net-entry-items', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Item added.', data: { item: await netEntry.createNetEntryItem(req, req.body) } })));
router.delete('/net-entry-items/:id', canChange, asyncHandler(async (req, res) => {
  await netEntry.deleteNetEntryItem(req, req.params.id);
  return sendSuccess(res, { message: 'Item removed.' });
}));

// ---- Masters > Business Partner (Administrator and Head office only: it holds bank details) ---
router.get('/business-partners', canChange, asyncHandler(async (req, res) => sendSuccess(res, { data: await businessPartner.listParties(req.query) })));
router.get('/party-types', (_req, res) => sendSuccess(res, { data: { items: businessPartner.PARTY_TYPES } }));
router.post('/business-partners', canChange, asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Business partner created.', data: { item: await businessPartner.createParty(req, req.body) } })));
router.put('/business-partners/:id', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Business partner updated.', data: { item: await businessPartner.updateParty(req, req.params.id, req.body) } })));
router.delete('/business-partners/:id', canChange, asyncHandler(async (req, res) => {
  await businessPartner.deleteParty(req, req.params.id);
  return sendSuccess(res, { message: 'Business partner deleted.' });
}));

// ---- Masters > Refresh, Material Rate Update, Update Bill Status, Update Bill No (Administrator and Head office only) ----
router.get('/refresh', canChange, asyncHandler(async (_req, res) => sendSuccess(res, { data: { last: await refresh.lastRefresh() } })));
router.post('/refresh', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Refresh success.', data: { last: await refresh.refreshMasters(req) } })));

router.get('/material-rates/partners', canChange, asyncHandler(async (req, res) => sendSuccess(res, { data: { items: await materialRate.lookupPartners(req.query) } })));
router.get('/material-rates', canChange, asyncHandler(async (req, res) => sendSuccess(res, { data: { items: await materialRate.getRates(req.query) } })));
router.get('/material-rates/file', canChange, asyncHandler(async (req, res) => {
  const { buffer, name } = await materialRate.ratesFile(req.query);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(Buffer.from(buffer));
}));
router.post('/material-rates/upload', canChange, express.raw({ type: 'application/octet-stream', limit: '2mb' }), asyncHandler(async (req, res) => sendSuccess(res, { message: 'Rates uploaded.', data: await materialRate.uploadRates(req, req.query, req.body) })));
router.put('/material-rates', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Rates saved.', data: await materialRate.saveRates(req, req.body) })));
router.post('/material-rates/copy', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Rates copied.', data: await materialRate.copyRates(req, req.body) })));

router.get('/bills', canChange, asyncHandler(async (req, res) => sendSuccess(res, { data: { items: await bills.searchBills(req.query) } })));
router.post('/bills/revoke', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Bills revoked.', data: await bills.revokeBills(req, req.body.ids) })));
router.put('/bills/:id/bill-no', canChange, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Bill no updated.', data: { item: await bills.updateBillNo(req, req.params.id, req.body) } })));

// ---- Reports (any signed-in user) ----
router.get('/reports/bills', asyncHandler(async (req, res) => sendSuccess(res, { data: await billReport.listBills(req.query) })));
router.get('/reports/bills/legs', asyncHandler(async (req, res) => {
  const code = req.user.scopeLocation ? LOCATION_CODES[req.user.scopeLocation] : null;
  if (code && !String(req.query.billNo || '').startsWith(`${code}/`)) return res.status(404).json({ success: false, message: 'Bill not found.' });
  return sendSuccess(res, { data: await billReport.billLegs(req.query.billNo) });
}));
router.get('/reports/stock', asyncHandler(async (req, res) => sendSuccess(res, { data: await baleReport.stockReport(req.query) })));
router.get('/reports/stock/materials', asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await baleReport.stockMaterials() } })));
router.get('/reports/bale-conversions', asyncHandler(async (req, res) => sendSuccess(res, { data: await baleReport.baleConversions(req.query) })));
router.get('/reports/bales/filters', asyncHandler(async (_req, res) => sendSuccess(res, { data: await baleReport.baleFilters() })));
router.get('/reports/bales', asyncHandler(async (req, res) => sendSuccess(res, { data: await baleReport.baleTransactions(req.query) })));
router.get('/reports/vendors', canSeePurchases, asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await more.reportVendors() } })));
router.get('/reports/partywise', canSeePurchases, asyncHandler(async (req, res) => sendSuccess(res, { data: await more.partywise(req.query) })));
router.get('/reports/partywise/filters', canSeePurchases, asyncHandler(async (_req, res) => sendSuccess(res, { data: await more.partywiseFilters() })));
router.get('/reports/partywise/download', canSeePurchases, asyncHandler(async (req, res) => {
  const { buffer, name } = await more.partywiseWorkbook(req.query);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
}));
router.get('/reports/activity-log', asyncHandler(async (req, res) => sendSuccess(res, { data: await more.activityLog(req.query) })));
router.get('/reports/rate-activity', canSeePurchases, asyncHandler(async (req, res) => sendSuccess(res, { data: await more.rateActivity(req.query) })));
router.get('/reports/rate-activity/filters', canSeePurchases, asyncHandler(async (_req, res) => sendSuccess(res, { data: { materials: await more.rateActivityMaterials() } })));
router.get('/delete-bale', canChange, asyncHandler(async (req, res) => sendSuccess(res, { data: await more.stockBales(req.query) })));
router.get('/delete-bale/materials', canChange, asyncHandler(async (_req, res) => sendSuccess(res, { data: { items: await more.stockBaleMaterials() } })));
router.delete('/delete-bale/:id', canChange, asyncHandler(async (req, res) => { await more.deleteBale(req, req.params.id); sendSuccess(res, { message: 'Bale deleted.' }); }));
router.get('/reports/summary/download', asyncHandler(async (req, res) => {
  const { buffer, name } = await billReport.summaryWorkbook(req.query);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
}));
router.get('/reports/vehicle-transaction/download', asyncHandler(async (req, res) => {
  const { buffer, name } = await billReport.vehicleTransactionWorkbook(req.query);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
}));

export default router;
