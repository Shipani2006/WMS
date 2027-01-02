import express, { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { ROLES } from '../../config/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as service from './wms.service.js';
import * as photos from './weighment-photos.service.js';
import * as loadSheets from './loadsheet.service.js';
import * as van from './van.service.js';
import * as vanMaster from './van-master.service.js';
import * as stock from './stock.service.js';
import * as conversion from './conversion.service.js';
import * as hub from './agent-hub.service.js';
import * as bales from './bale.service.js';
import * as weights from './weight-source.service.js';
import { AppError } from '../../utils/AppError.js';

const router = Router();
router.use(authenticate);
// Deleting, revoking and confirming are corrections / approvals: the godown (entry-only) role may not do them.
const canCorrect = authorize(ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR);
// Profit / loss and trip costs are for supervisors and above; the entry-only (godown) role does not see them.
const canSeeMoney = authorize(ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR);
// Every :id in this module is a number; anything else is simply not found (not a database error).
router.param('id', (_req, res, next, id) => (/^\d+$/.test(id) ? next() : res.status(404).json({ success: false, message: 'Record not found.' })));

router.get('/partners', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Parties.', data: await service.searchPartners({ kind: req.query.kind, q: req.query.q, locationId: req.query.locationId }, req) })));
router.get('/options', asyncHandler(async (_req, res) =>
  sendSuccess(res, { message: 'WMS options.', data: await service.getOptions() })));

// The rate already set for a material in WMS Trans > Masters > Material Rate Update.
router.get('/material-rate', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Material rate.', data: await service.materialRate(req.query, req) })));

// the token becomes part of a file name, so only the 32 hex digits the screen makes are accepted
const tokenOf = (x) => (/^[a-f0-9]{32}$/i.test(String(x || '')) ? String(x) : '');
const legOf = (x) => (['Load', 'Empty'].includes(String(x)) ? String(x) : '');
/** The scale the request means, or null. Camera boxes stay quiet while no PC is chosen. */
const cameraTarget = async (req) => {
  try {
    return (await hub.pickScale(req.user, String(req.query.bridge || ''), String(req.query.station || ''))).target;
  } catch (e) {
    if (e instanceof AppError) return null;
    throw e;
  }
};

router.get('/weighbridge/stations', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighbridge PCs.', data: await hub.stations(req.user) })));

// The weight only: the photos are a request of their own, so a slow camera never delays it.
router.get('/weighbridge/reading', asyncHandler(async (req, res) => {
  const reading = await service.readWeighbridge(String(req.query.bridge || ''), Number(req.query.below) || 0, Number(req.query.above) || 0,
    { user: req.user, station: String(req.query.station || '') });
  // kept, so that Finish can tell a weight that was read from one that was typed
  await weights.recordReading(req.user, { ...reading, token: tokenOf(req.query.token), leg: legOf(req.query.leg) });
  return sendSuccess(res, { message: 'Weighbridge reading.', data: reading });
}));

router.post('/weighbridge/capture', asyncHandler(async (req, res) => {
  const bridge = String(req.query.bridge || '');
  if (!service.BRIDGES.includes(bridge)) throw new AppError('Select a weighbridge first.', 400);
  const leg = legOf(req.query.leg);
  const token = tokenOf(req.query.token);
  if (!leg || !token) throw new AppError('A photo belongs to the Load or the Empty weighing.', 400);
  if (await photos.isAttached(token)) throw new AppError('That bill is already saved; its photos cannot be changed.', 409);
  await photos.assertOwnPhotos(token, req.user);
  photos.rememberStarter(token, req.user);
  const { target } = await hub.pickScale(req.user, bridge, String(req.query.station || ''));
  return sendSuccess(res, { message: 'Photos.', data: await photos.captureLeg({ target, bridge, leg, token }) });
}));

router.get('/weighbridge/photo/:token/:leg/:camera', asyncHandler(async (req, res) => {
  // until it is on a bill, a photo belongs to the person weighing
  if (!(await photos.billNoOfToken(req.params.token))) await photos.assertOwnPhotos(req.params.token, req.user);
  // once saved on a bill, a location user sees the photo only if the bill is of their own location
  if (req.user.scopeLocation) {
    const billNo = await photos.billNoOfToken(req.params.token);
    if (billNo && !billNo.startsWith(`${service.LOCATION_CODES[req.user.scopeLocation]}/`)) return res.status(404).json({ success: false, message: 'Photo not found.' });
  }
  const buf = await photos.readPhoto(req.params.token, req.params.leg, req.params.camera);
  res.set('content-type', buf.contentType || 'image/jpeg');
  res.set('cache-control', 'private, max-age=86400');
  return res.send(buf);
}));

/** What the cameras see right now, so the lorry can be lined up before weighing. */
router.get('/weighbridge/live/:camera', asyncHandler(async (req, res) => {
  const buf = await photos.liveFrame(await cameraTarget(req), req.params.camera);
  res.set('content-type', buf.contentType);
  res.set('cache-control', 'no-store');
  return res.send(buf);
}));

router.get('/weighbridge/cameras', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Cameras.', data: { count: await photos.cameraCount(await cameraTarget(req)) } })));

/**
 * A photo chosen by hand, for a bridge with no camera yet or one that failed.
 * The picture is the whole body: one file, so there is nothing to un-wrap and
 * no multipart parser to add. The limit is above a phone photo; the service
 * checks the real bytes before anything is written.
 */
router.post('/weighbridge/photo/:token/:leg/:camera',
  express.raw({ type: ['image/jpeg', 'image/png'], limit: '10mb' }),
  asyncHandler(async (req, res) => {
    await photos.assertOwnPhotos(req.params.token, req.user);
    photos.rememberStarter(req.params.token, req.user);
    return sendSuccess(res, {
      status: 201,
      message: 'Photo added.',
      data: await photos.savePhotoUpload({
        token: req.params.token,
        leg: req.params.leg,
        camera: req.params.camera,
        buffer: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
        bridge: String(req.query.bridge || '').slice(0, 40),
      }),
    });
  }));

router.get('/weighments/:id/photos', asyncHandler(async (req, res) => {
  // a location user sees only the photos of bills of their own location
  if (req.user.scopeLocation) {
    const w = await service.getWeighment(Number(req.params.id));
    if (!String(w.billNo).startsWith(`${service.LOCATION_CODES[req.user.scopeLocation]}/`)) return res.status(404).json({ success: false, message: 'Weighment not found.' });
  }
  // ?inline=1 embeds the bytes, which is what the printed bill needs
  return sendSuccess(res, { message: 'Weighment photos.', data: await photos.photosOfWeighment(Number(req.params.id), { inline: req.query.inline === '1' }) });
}));

// ---- Bale QR scans ----
router.get('/bales', asyncHandler(async (req, res) => sendSuccess(res, { message: 'Scanned bales.', data: await bales.listScans(req.query, req) })));
router.post('/bales', asyncHandler(async (req, res) => sendSuccess(res, { status: 201, message: 'Bale added.', data: await bales.scanBale(req.body || {}, req) })));
router.delete('/bales/:id', canCorrect, asyncHandler(async (req, res) => sendSuccess(res, { message: 'Bale removed.', data: await bales.deleteScan(Number(req.params.id) || 0, req) })));
router.get('/bales/machines', asyncHandler(async (_req, res) => sendSuccess(res, { message: 'Bale machines.', data: await bales.listMachines() })));
router.post('/bales/machines', authorize(ROLES.ADMIN), asyncHandler(async (req, res) =>
  sendSuccess(res, { status: 201, message: 'Bale machine saved.', data: await bales.addMachine(req.body || {}, req) })));

router.get('/weighments', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighments.', data: await service.listWeighments({ locationId: req.user.scopeLocation, q: String(req.query.q || ''), kind: ['sale', 'net', 'gross'].includes(req.query.kind) ? req.query.kind : '' }) })));

// for the print pages: also finds the bills brought over from the old software
router.get('/weighments/by-number', asyncHandler(async (req, res) => {
  const w = await service.billByNumber(req.query.billNo);
  if (req.user.scopeLocation && !String(w.billNo).startsWith(`${service.LOCATION_CODES[req.user.scopeLocation]}/`)) return res.status(404).json({ success: false, message: 'Weighment not found.' });
  return sendSuccess(res, { message: 'Weighment.', data: w });
}));

router.get('/weighments/:id', asyncHandler(async (req, res) => {
  const w = await service.getWeighment(Number(req.params.id));
  // a location user sees only bills of their own location
  if (req.user.scopeLocation && !String(w.billNo).startsWith(`${service.LOCATION_CODES[req.user.scopeLocation]}/`)) return res.status(404).json({ success: false, message: 'Weighment not found.' });
  return sendSuccess(res, { message: 'Weighment.', data: w });
}));

router.post('/weighments', asyncHandler(async (req, res) =>
  sendSuccess(res, { status: 201, message: 'Weighment saved.', data: await service.createWeighment(req.body || {}, req) })));

router.patch('/weighments/:id/dispatch', asyncHandler(async (req, res) => {
  if (req.user.scopeLocation) {
    const w = await service.getWeighment(Number(req.params.id));
    if (!String(w.billNo).startsWith(`${service.LOCATION_CODES[req.user.scopeLocation]}/`)) return res.status(404).json({ success: false, message: 'Weighment not found.' });
  }
  return sendSuccess(res, { message: 'Dispatch details saved.', data: await service.updateDispatch(Number(req.params.id), req.body || {}, req) });
}));

router.get('/sale-orders', asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Sale orders.', data: await service.listSaleOrders({ includeClosed: req.query.all === '1' }) })));

router.post('/sale-orders', canCorrect, asyncHandler(async (req, res) =>
  sendSuccess(res, { status: 201, message: 'Sale order raised.', data: await service.createSaleOrder(req.body || {}, req) })));

router.delete('/sale-orders/:id', canCorrect, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Sale order deleted.', data: await service.deleteSaleOrder(Number(req.params.id), req) })));

router.patch('/weighments/:id/confirm', canCorrect, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Bill confirmed.', data: await service.confirmWeighment(Number(req.params.id), req) })));

router.delete('/weighments/:id', canCorrect, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Weighment deleted.', data: await service.deleteWeighment(Number(req.params.id), req, { force: req.query.force === '1' }) })));

// ---- Load Sheet ----
router.get('/load-sheets', canSeeMoney, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Load sheets.', data: await loadSheets.listLoadSheets({ from: String(req.query.from || ''), to: String(req.query.to || ''), balance: String(req.query.balance || '') }) })));
router.get('/load-sheets/:id', canSeeMoney, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Load sheet.', data: await loadSheets.getLoadSheet(Number(req.params.id)) })));
router.post('/load-sheets', canSeeMoney, asyncHandler(async (req, res) =>
  sendSuccess(res, { status: 201, message: 'Load sheet saved.', data: await loadSheets.createLoadSheet(req.body || {}, req) })));
router.put('/load-sheets/:id', canSeeMoney, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Load sheet updated.', data: await loadSheets.updateLoadSheet(Number(req.params.id), req.body || {}, req) })));
router.delete('/load-sheets/:id', canCorrect, asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Load sheet deleted.', data: await loadSheets.deleteLoadSheet(Number(req.params.id), req) })));

// ---- Van ----
const vq = (req) => ({ from: String(req.query.from || ''), to: String(req.query.to || ''), locationId: Number(req.query.locationId) || 0 });
const ok = (res, data, message = 'OK', status = 200) => sendSuccess(res, { status, message, data });
// Van master: the list of vans itself. Only admin / head / supervisor may change it.
router.get('/van/vans', asyncHandler(async (req, res) => ok(res, await vanMaster.listVans({ includeInactive: req.query.all === '1' }))));
router.post('/van/vans', canCorrect, asyncHandler(async (req, res) => ok(res, await vanMaster.createVan(req.body || {}, req), 'Van added.', 201)));
router.put('/van/vans/:id', canCorrect, asyncHandler(async (req, res) => ok(res, await vanMaster.updateVan(Number(req.params.id), req.body || {}, req), 'Van updated.')));
router.delete('/van/vans/:id', canCorrect, asyncHandler(async (req, res) => ok(res, await vanMaster.deleteVan(Number(req.params.id), req), 'Van removed.')));

// a location user works with the van orders of their own godown only
const ownOrder = async (req) => {
  const o = await van.getOrder(Number(req.params.id));
  if (req.user.scopeLocation && o.locationId !== req.user.scopeLocation) throw new AppError('Van purchase order not found.', 404);
  return o;
};
const ownBody = (req) => ({ ...(req.body || {}), ...(req.user.scopeLocation ? { locationId: req.user.scopeLocation } : {}) });
router.get('/van/options', asyncHandler(async (req, res) => {
  const o = await van.getOptions();
  return ok(res, req.user.scopeLocation ? { ...o, locations: o.locations.filter((l) => l.id === req.user.scopeLocation) } : o);
}));
router.get('/van/orders', asyncHandler(async (req, res) => ok(res, await van.listOrders({ ...vq(req), ...(req.user.scopeLocation ? { locationId: req.user.scopeLocation } : {}) }))));
router.get('/van/orders/:id', asyncHandler(async (req, res) => ok(res, await ownOrder(req))));
router.post('/van/orders', asyncHandler(async (req, res) => ok(res, await van.createOrder(ownBody(req), req), 'Van purchase order saved.', 201)));
router.put('/van/orders/:id', asyncHandler(async (req, res) => { await ownOrder(req); return ok(res, await van.updateOrder(Number(req.params.id), ownBody(req), req), 'Van purchase order updated.'); }));
router.delete('/van/orders/:id', canCorrect, asyncHandler(async (req, res) => ok(res, await van.deleteOrder(Number(req.params.id), req), 'Van purchase order deleted.')));
router.post('/van/orders/:id/billing', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.proceedBilling(Number(req.params.id), req), 'Sent to billing.')));
router.get('/van/sheets', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.listSheets(vq(req)))));
router.get('/van/sheets/:id', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.getSheet(Number(req.params.id)))));
router.put('/van/sheets/:id', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.saveSheet(Number(req.params.id), req.body || {}, Boolean(req.body?.submit), req), 'Van sheet saved.')));
router.delete('/van/sheets/:id', canCorrect, asyncHandler(async (req, res) => ok(res, await van.revokeSheet(Number(req.params.id), req, { force: req.query.force === '1' }), 'Van sheet revoked.')));
router.get('/van/reports/detail', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.detailReport(vq(req)))));
router.get('/van/reports/monthly', canSeeMoney, asyncHandler(async (req, res) => ok(res, await van.monthlyReport(vq(req)))));

// ---- Stock Available For Sale ----
// a location user sees the stock of their own godown only
const stockLocations = (req) => (req.user.scopeLocation ? String(req.user.scopeLocation) : req.query.locationIds);
router.get('/stock/options', asyncHandler(async (req, res) => {
  const o = await stock.getOptions();
  return ok(res, req.user.scopeLocation ? { ...o, locations: o.locations.filter((l) => l.id === req.user.scopeLocation) } : o);
}));
router.get('/stock/loose', asyncHandler(async (req, res) => ok(res, await stock.looseReport({ asOf: req.query.asOf, locationIds: stockLocations(req), groupIds: req.query.groupIds, itemIds: req.query.itemIds }))));
router.get('/stock/bale', asyncHandler(async (req, res) => ok(res, await stock.baleReport({ asOf: req.query.asOf, locationIds: stockLocations(req), materialNames: req.query.materials }))));

// ---- Conversion (loose material -> bale) ----
const cv = (res, message, data, status = 200) => sendSuccess(res, { status, message, data });
router.get('/conversions/options', asyncHandler(async (_req, res) => cv(res, 'Conversion options.', await conversion.getOptions())));
router.get('/conversions', asyncHandler(async (req, res) => cv(res, 'Conversions.', await conversion.listConversions(req.query || {}, req))));
router.post('/conversions', canCorrect, asyncHandler(async (req, res) => cv(res, 'Converted.', await conversion.createConversion(req.body || {}, req), 201)));
router.delete('/conversions/:id', canCorrect, asyncHandler(async (req, res) => cv(res, 'Conversion deleted.', await conversion.deleteConversion(Number(req.params.id), req, { force: req.query.force === '1' }))));

export default router;
