/**
 * /api/v1 — the door another application of ours comes in by.
 *
 * The Conversion app is the first: it weighs loose material, bales it, and the bales
 * have to show in this application's Bale Conversion Report, Stock Report and
 * Delete Bale screen. It does not reimplement any of that; it calls the same
 * services the Conversion screen calls, so one set of rules holds for both.
 *
 * Why this lives apart from /api/wms:
 *   - /api/wms is OURS. It changes whenever our screens change.
 *   - /api/v1 is a PROMISE to someone else. Once their app ships against it, a field
 *     is not renamed and a path is not moved. A breaking change becomes /api/v2.
 *
 * Every route here takes an API key (never a person's session), is pinned to that
 * key's location, and is written into audit_logs under the client's name.
 */
import crypto from 'node:crypto';
import express from 'express';
import { apiKey, requireScope } from '../../middleware/apiKey.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import * as bales from '../wms/bale.service.js';
import * as conversion from '../wms/conversion.service.js';
import * as wms from '../wms/wms.service.js';
import { BALE_MATERIALS, looseReport } from '../wms/stock.service.js';
import * as baleReport from '../wms-trans/bale-report.service.js';
import * as billReport from '../wms-trans/bill-report.service.js';
import * as moreReports from '../wms-trans/more-reports.service.js';
import { openapi } from './openapi.js';

const router = express.Router();

/**
 * Runs a write once, however many times it is sent.
 *
 * A program retries when an answer is slow or a connection drops, and a retried
 * write must not become a second bill. The caller sends an Idempotency-Key; the
 * first answer is kept against it and replayed on a retry. The same key with a
 * different body is a mistake in the caller, not a retry, so it is refused.
 */
async function replayable(req, res, options) {
  const idem = String(req.get('Idempotency-Key') || '').trim();
  if (!idem) throw new AppError('Send an Idempotency-Key header, so a retry cannot record this twice.', 400);
  if (idem.length > 80) throw new AppError('Idempotency-Key is too long (most 80 characters).', 400);
  // held until the answer is kept, so two copies sent together cannot both run
  const lockName = `idem:${crypto.createHash('sha256').update(`${req.apiClient.id}:${idem}`).digest('hex').slice(0, 50)}`;
  const conn = await pool.getConnection();
  try {
    const [[g]] = await conn.query('SELECT GET_LOCK(?, 30) AS ok', [lockName]);
    if (!Number(g.ok)) throw new AppError('The same request is still being recorded. Try again shortly.', 503);
    return await once(req, res, idem, options);
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    conn.release();
  }
}

async function once(req, res, idem, { endpoint, body, run, message }) {
  const reqHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

  const [[seen]] = await pool.query(
    'SELECT req_hash AS h, res_status AS s, res_body AS b FROM wms_api_idempotency WHERE client_id = ? AND idem_key = ? LIMIT 1',
    [req.apiClient.id, idem]
  );
  if (seen) {
    if (seen.h !== reqHash) throw new AppError('That Idempotency-Key was already used with a different request.', 409);
    return res.status(seen.s).json(JSON.parse(seen.b));
  }

  const data = await run(body);
  const payload = { success: true, message, data };
  await pool.query(
    'INSERT IGNORE INTO wms_api_idempotency (client_id, idem_key, endpoint, req_hash, res_status, res_body) VALUES (?, ?, ?, ?, ?, ?)',
    [req.apiClient.id, idem, endpoint, reqHash, 201, JSON.stringify(payload)]
  );
  const label = data?.item?.billNo || data?.item?.id || '';
  await recordAudit({
    req, module: 'api', action: endpoint.split(' ')[1].split('/').pop() + '_created',
    summary: `${req.apiClient.name} called ${endpoint}${label ? ` and got ${label}` : ''}`,
    recordLabel: String(label),
  }).catch(() => {});
  return res.status(201).json(payload);
}

// ---- The documentation, open without a key so their developer can read it ------
router.get('/openapi.json', (_req, res) => res.json(openapi));
router.get('/docs', (_req, res) => { res.type('html').send(DOCS_PAGE); });

// ---- Everything below needs a key ----------------------------------------------
router.use(apiKey);

/** Who am I, and what may I do? The first call to make when setting the other app up. */
router.get('/whoami', asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Key accepted.',
  data: { client: req.apiClient.name, locationId: req.apiClient.locationId, scopes: req.apiClient.scopes },
})));

/** The materials: what may be converted, and what it may be converted into. */
router.get('/materials', requireScope('masters.READ'), asyncHandler(async (_req, res) => {
  const o = await conversion.getOptions();
  return sendSuccess(res, { message: 'Materials.', data: { loose: o.fromMaterials, bale: o.toMaterials } });
}));

/** Loose stock on hand at this client's location — what there is to convert. */
router.get('/stock/loose', requireScope('stock.READ'), asyncHandler(async (req, res) => {
  const rows = await looseReport({ asOf: req.query.asOf, locationIds: [req.apiClient.locationId] });
  return sendSuccess(res, { message: 'Loose stock.', data: { items: rows.map((r) => ({ materialName: r.materialName, materialGroup: r.materialGroup, weight: Number(r.weight) })) } });
}));

/** Bale stock on hand at this client's location. */
router.get('/stock/bales', requireScope('stock.READ'), asyncHandler(async (req, res) => {
  const r = await baleReport.stockReport({ locationId: req.apiClient.locationId, material: req.query.material });
  return sendSuccess(res, { message: 'Bale stock.', data: { items: r.items || r.rows || r } });
}));

/**
 * Everything the two boxes of a conversion screen need, in one call: what is on the
 * floor here to convert from, and what it may be baled into. Declared before
 * /conversions/:billNo, or "options" would be read as a bill number.
 */
router.get('/conversions/options', requireScope('conversions.READ'), asyncHandler(async (req, res) => {
  const stock = await looseReport({ locationId: req.apiClient.locationId });
  const rows = stock.items || stock.rows || stock;
  return sendSuccess(res, {
    message: 'Conversion options.',
    data: {
      // only what there is stock of: a phone should not offer a material with nothing on the floor
      fromMaterials: rows.filter((r) => Number(r.weight) > 0).map((r) => ({ materialName: r.materialName, available: Number(r.weight) })),
      toMaterials: BALE_MATERIALS,
    },
  });
}));

/** The conversions this location has recorded, newest first. */
router.get('/conversions', requireScope('conversions.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Conversions.', data: { items: await conversion.listConversions({}, req) },
})));

/** One conversion, by its bill number. */
router.get('/conversions/:billNo', requireScope('conversions.READ'), asyncHandler(async (req, res) => {
  const list = await conversion.listConversions({}, req);
  const one = list.find((c) => c.billNo === req.params.billNo);
  if (!one) throw new AppError('No conversion with that bill number at this location.', 404);
  return sendSuccess(res, { message: 'Conversion.', data: { item: one } });
}));

// ---- Masters ------------------------------------------------------------------

/** The godowns. A key sees its own, so this is mostly to put a name to the id. */
router.get('/locations', requireScope('masters.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Locations.',
  data: { items: Object.entries(wms.LOCATION_CODES).map(([id, code]) => ({ id: Number(id), code, isYours: Number(id) === req.apiClient.locationId })) },
})));

/** Vendors or customers. Vendors are this location's own series, with the godowns. */
router.get('/partners', requireScope('masters.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Partners.',
  data: { items: await wms.searchPartners({ kind: req.query.kind === 'vendor' ? 'vendor' : 'customer', q: req.query.q }, req) },
})));

/** Everything a weighment entry needs: materials, bridges, supervisors and the rest. */
router.get('/options', requireScope('masters.READ'), asyncHandler(async (_req, res) => sendSuccess(res, {
  message: 'Options.', data: await wms.getOptions(),
})));

// ---- Weighments ----------------------------------------------------------------

/** Bills of this location, newest first. `q` searches the bill and vehicle numbers. */
router.get('/weighments', requireScope('weighments.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Weighments.',
  data: { items: await wms.listWeighments({ locationId: req.apiClient.locationId, q: String(req.query.q || ''), kind: ['sale', 'net', 'gross'].includes(req.query.kind) ? req.query.kind : '' }) },
})));

/** One bill with its materials. A bill of another godown is not found, not refused. */
router.get('/weighments/:id', requireScope('weighments.READ'), asyncHandler(async (req, res) => {
  const w = await wms.getWeighment(Number(req.params.id));
  const code = wms.LOCATION_CODES[req.apiClient.locationId];
  if (!String(w.billNo).startsWith(`${code}/`)) throw new AppError('No weighment with that id at this location.', 404);
  return sendSuccess(res, { message: 'Weighment.', data: { item: w } });
}));

/** Record a finished weighment. Idempotent, for the same reason a conversion is. */
router.post('/weighments', requireScope('weighments.CREATE'), asyncHandler(async (req, res) => replayable(req, res, {
  endpoint: 'POST /api/v1/weighments',
  body: req.body || {},
  run: async (body) => ({ item: await wms.createWeighment(body, req) }),
  message: 'Weighment saved.',
})));

/** Sale orders waiting at this location, for a sale weighment. */
router.get('/sale-orders', requireScope('weighments.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Sale orders.', data: { items: await wms.listSaleOrders({ includeClosed: req.query.all === '1' }) },
})));

// ---- Reports -------------------------------------------------------------------

/** Bills between two dates: the Vehicle Transaction Report, as data. */
router.get('/reports/bills', requireScope('reports.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Bills.',
  data: await billReport.listBills({ from: req.query.from, to: req.query.to, locationId: req.apiClient.locationId, billNo: req.query.billNo, vehicleNo: req.query.vehicleNo }),
})));

/** Every weighing of one bill: Load, each Transaction, Empty. */
router.get('/reports/bills/:billNo/legs', requireScope('reports.READ'), asyncHandler(async (req, res) => {
  const code = wms.LOCATION_CODES[req.apiClient.locationId];
  if (!String(req.params.billNo).startsWith(`${code}/`)) throw new AppError('No bill with that number at this location.', 404);
  return sendSuccess(res, { message: 'Bill legs.', data: await billReport.billLegs(req.params.billNo) });
}));

/** One line per weighing, across a date range: the Activity Log Report. */
router.get('/reports/activity', requireScope('reports.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Activity.',
  data: await moreReports.activityLog({ from: req.query.from, to: req.query.to, locationId: req.apiClient.locationId, billNo: req.query.billNo }),
})));

/** Purchases by vendor and material, between two dates. */
router.get('/reports/partywise', requireScope('reports.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Party-wise purchases.',
  data: await moreReports.partywise({ from: req.query.from, to: req.query.to, locationId: req.apiClient.locationId }),
})));

// ---- Conversions ----------------------------------------------------------------

/**
 * Record a conversion: loose material out, one bale material in.
 *
 * A retry must not make a second bill, so an Idempotency-Key header is required.
 * Send the same key again and the first answer comes back unchanged; send the same
 * key with a different body and it is refused, because that is a mistake in the
 * caller, not a retry.
 */
router.post('/conversions', requireScope('conversions.CREATE'), asyncHandler(async (req, res) => replayable(req, res, {
  endpoint: 'POST /api/v1/conversions',
  body: { toMaterial: req.body?.toMaterial, items: req.body?.items, allowShortage: !!req.body?.allowShortage },
  run: async (body) => ({ item: await conversion.createConversion(body, req) }),
  message: 'Conversion recorded.',
})));

/**
 * Takes a conversion back out. The bales it made leave the stock again, so this is
 * refused once those bales have been sold or scanned onto a bill. A key may only
 * undo its own godown's work: another godown's bill is not found, not refused.
 */
router.delete('/conversions/:id', requireScope('conversions.DELETE'), asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const mine = await conversion.listConversions({}, req);
  if (!mine.some((c) => c.id === id)) throw new AppError('No conversion with that id at this location.', 404);
  const data = await conversion.deleteConversion(id, req, { force: false });
  return sendSuccess(res, { message: 'Conversion removed.', data });
}));

// ---- Bale stickers --------------------------------------------------------------

/**
 * A phone has a camera, so it is the natural QR reader. The sticker is printed by
 * the bale terminal; this only reads it. The same rules as the web screen: 40
 * characters, a real date, an Item Master material, this godown's machine, once only.
 */
router.get('/bales', requireScope('bales.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Scanned bales.', data: { items: await bales.listScans({ locationId: req.apiClient.locationId }, req) },
})));

router.post('/bales', requireScope('bales.CREATE'), asyncHandler(async (req, res) => replayable(req, res, {
  endpoint: 'POST /api/v1/bales',
  body: { code: req.body?.code },
  run: async (body) => ({ item: await bales.scanBale({ ...body, locationId: req.apiClient.locationId }, req) }),
  message: 'Bale added.',
})));

/** A sticker scanned by mistake. Without this the once-only rule makes it permanent. */
router.delete('/bales/:id', requireScope('bales.DELETE'), asyncHandler(async (req, res) =>
  sendSuccess(res, { message: 'Bale scan removed.', data: await bales.removeScan(req.params.id, req) })));

/** The bale machines of this godown, so the app can say which presses it accepts. */
router.get('/bales/machines', requireScope('masters.READ'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Bale machines.',
  data: { items: (await bales.listMachines()).filter((m) => m.locationId === req.apiClient.locationId) },
})));

const DOCS_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Claritas WMS - API v1</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
 body{margin:0;font:15px/1.6 system-ui,Segoe UI,sans-serif;color:#0f172a;background:#f8fafc}
 header{background:#0f172a;color:#fff;padding:28px 32px}
 header h1{margin:0;font-size:22px} header p{margin:6px 0 0;color:#94a3b8;font-size:14px}
 main{max-width:860px;margin:0 auto;padding:28px 32px 60px}
 h2{font-size:16px;margin:28px 0 10px;padding-bottom:6px;border-bottom:1px solid #e2e8f0}
 code,pre{font-family:ui-monospace,Consolas,monospace;font-size:13px}
 pre{background:#0f172a;color:#e2e8f0;padding:14px 16px;border-radius:8px;overflow:auto}
 table{border-collapse:collapse;width:100%;margin:10px 0;background:#fff}
 th,td{border:1px solid #e2e8f0;padding:7px 10px;text-align:left;vertical-align:top}
 th{background:#f1f5f9;font-weight:600} .m{font-weight:700;color:#2563eb}
 .grp{background:#f8fafc;font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#475569}
 .note{background:#eff6ff;border-left:3px solid #2563eb;padding:10px 14px;border-radius:0 6px 6px 0;margin:14px 0}
</style></head><body>
<header><h1>Claritas WMS &mdash; API v1</h1>
<p>One API for the whole application &mdash; masters, weighments, stock, conversions and reports. Machine access by API key.</p></header><main>
<div class="note"><b>Every call needs a key.</b> Send it as <code>X-API-Key: wmsk_&hellip;</code>.
A key belongs to one godown, and every call is pinned to it. Ask the WMS administrator for a key; it is shown once.</div>
<h2>Shape of every answer</h2>
<pre>{ "success": true, "message": "Conversion recorded.", "data": { ... } }</pre>
<p>A failure has <code>success: false</code> and a <code>message</code> meant to be read by a person. The HTTP status carries the kind:
400 the request is wrong, 401 the key is missing or dead, 403 the key lacks that scope, 404 not here,
409 it clashes with what is already stored, 429 too many calls, 503 busy &mdash; retry.</p>
<h2>Endpoints</h2>
<table><tr><th>Method</th><th>Path</th><th>Scope</th><th>What it does</th></tr>
<tr><td class="m">GET</td><td>/whoami</td><td>&mdash;</td><td>Checks the key and reports the godown and scopes. Start here.</td></tr>
<tr><td colspan="4" class="grp">Masters</td></tr>
<tr><td class="m">GET</td><td>/locations</td><td>masters.READ</td><td>The godowns, and which one this key is for.</td></tr>
<tr><td class="m">GET</td><td>/partners?kind=vendor|customer&amp;q=</td><td>masters.READ</td><td>Vendors (this location's series, with the godowns) or customers.</td></tr>
<tr><td class="m">GET</td><td>/materials</td><td>masters.READ</td><td>Loose materials, and the bale materials they become.</td></tr>
<tr><td class="m">GET</td><td>/options</td><td>masters.READ</td><td>Everything a weighment entry needs: materials, bridges, supervisors.</td></tr>
<tr><td colspan="4" class="grp">Weighments</td></tr>
<tr><td class="m">GET</td><td>/weighments?q=&amp;kind=</td><td>weighments.READ</td><td>Bills of this godown, newest first.</td></tr>
<tr><td class="m">GET</td><td>/weighments/{id}</td><td>weighments.READ</td><td>One bill with its materials.</td></tr>
<tr><td class="m">POST</td><td>/weighments</td><td>weighments.CREATE</td><td>Records a finished weighment. Needs <code>Idempotency-Key</code>.</td></tr>
<tr><td class="m">GET</td><td>/sale-orders</td><td>weighments.READ</td><td>Sale orders waiting, for a sale weighment.</td></tr>
<tr><td colspan="4" class="grp">Stock</td></tr>
<tr><td class="m">GET</td><td>/stock/loose</td><td>stock.READ</td><td>Loose stock on hand.</td></tr>
<tr><td class="m">GET</td><td>/stock/bales</td><td>stock.READ</td><td>Bale stock on hand.</td></tr>
<tr><td colspan="4" class="grp">Conversions</td></tr>
<tr><td class="m">GET</td><td>/conversions/options</td><td>conversions.READ</td><td>Both boxes of a conversion screen in one call: what is on the floor here, and what it may be baled into.</td></tr>
<tr><td class="m">GET</td><td>/conversions</td><td>conversions.READ</td><td>Conversions recorded here, newest first.</td></tr>
<tr><td class="m">GET</td><td>/conversions/{billNo}</td><td>conversions.READ</td><td>One conversion.</td></tr>
<tr><td class="m">POST</td><td>/conversions</td><td>conversions.CREATE</td><td>Records a conversion. Needs <code>Idempotency-Key</code>.</td></tr>
<tr><td class="m">DELETE</td><td>/conversions/{id}</td><td>conversions.DELETE</td><td>Takes one back out. Refused once its bales have been sold.</td></tr>
<tr class="grp"><td colspan="4">Bale stickers</td></tr>
<tr><td class="m">GET</td><td>/bales</td><td>bales.READ</td><td>Stickers scanned here, newest first.</td></tr>
<tr><td class="m">POST</td><td>/bales</td><td>bales.CREATE</td><td>Reads a 40 character sticker. Needs <code>Idempotency-Key</code>.</td></tr>
<tr><td class="m">DELETE</td><td>/bales/{id}</td><td>bales.DELETE</td><td>Removes a mis-scan, so the sticker can be read again.</td></tr>
<tr><td class="m">GET</td><td>/bales/machines</td><td>masters.READ</td><td>The bale presses of this godown.</td></tr>
<tr><td colspan="4" class="grp">Reports</td></tr>
<tr><td class="m">GET</td><td>/reports/bills?from=&amp;to=</td><td>reports.READ</td><td>Bills between two dates (Vehicle Transaction Report).</td></tr>
<tr><td class="m">GET</td><td>/reports/bills/{billNo}/legs</td><td>reports.READ</td><td>Every weighing of one bill.</td></tr>
<tr><td class="m">GET</td><td>/reports/activity?from=&amp;to=</td><td>reports.READ</td><td>One line per weighing (Activity Log Report).</td></tr>
<tr><td class="m">GET</td><td>/reports/partywise?from=&amp;to=</td><td>reports.READ</td><td>Purchases by vendor and material.</td></tr>
</table>
<h2>Scopes</h2>
<p>A key carries scopes, written as <code>module.ACTION</code>:
<code>masters.READ</code>, <code>weighments.READ</code>, <code>weighments.CREATE</code>,
<code>stock.READ</code>, <code>conversions.READ</code>, <code>conversions.CREATE</code>,
<code>reports.READ</code>. <code>module.*</code> gives a whole module and <code>*</code> gives everything.
A call outside the key's scopes is refused with 403. Ask for the narrowest set that does your job.</p>
<h2>Recording a conversion</h2>
<pre>POST /api/v1/conversions
X-API-Key: wmsk_&hellip;
Idempotency-Key: 9f1c-2026-12-29-0001
Content-Type: application/json

{
  "toMaterial": "1100-LOCAL BOX BALE",
  "items": [
    { "materialName": "1001-LOCAL BOX", "weight": 500 },
    { "materialName": "3001-OLD NEWS PAPER", "weight": 300 }
  ]
}</pre>
<p>The answer carries the bill number this application issued:</p>
<pre>201 Created
{ "success": true, "message": "Conversion recorded.",
  "data": { "item": { "id": 41, "billNo": "BH/ASM/2627/0007",
                      "weight": 800, "toMaterial": "1100-LOCAL BOX BALE" } } }</pre>
<div class="note"><b>Idempotency-Key is required.</b> Pick one per conversion and keep it for every retry of that
same conversion. Send it again and the first answer comes back, unchanged &mdash; no second bill. Send it with a
different body and the call is refused with 409, because that is a mistake, not a retry.</div>
<h2>What happens on our side</h2>
<p>The conversion goes through the same rules as the Conversion screen in WMS: the loose stock is checked
(409 if there is not enough, unless you send <code>"allowShortage": true</code>), a stock lock is taken so a sale
cannot spend the same material at the same moment, the <code>ASM</code> bill number is issued, and the ledger rows are
written &mdash; loose out, bale in. From that moment the bales appear in <b>Bale Conversion Report</b>,
<b>Stock Report</b> and <b>Delete Bale</b>. Nothing further is needed from the calling application.</p>
<h2>Machine-readable</h2>
<p><a href="/api/v1/openapi.json">/api/v1/openapi.json</a> &mdash; the OpenAPI 3.1 description, for generating a client.</p>
</main></body></html>`;

export default router;
