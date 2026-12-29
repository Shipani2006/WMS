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
import * as conversion from '../wms/conversion.service.js';
import { looseReport } from '../wms/stock.service.js';
import * as baleReport from '../wms-trans/bale-report.service.js';
import { openapi } from './openapi.js';

const router = express.Router();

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
router.get('/materials', requireScope('conversions:read', 'conversions:write'), asyncHandler(async (_req, res) => {
  const o = await conversion.getOptions();
  return sendSuccess(res, { message: 'Materials.', data: { loose: o.fromMaterials, bale: o.toMaterials } });
}));

/** Loose stock on hand at this client's location — what there is to convert. */
router.get('/stock/loose', requireScope('conversions:read', 'conversions:write'), asyncHandler(async (req, res) => {
  const rows = await looseReport({ asOf: req.query.asOf, locationIds: [req.apiClient.locationId] });
  return sendSuccess(res, { message: 'Loose stock.', data: { items: rows.map((r) => ({ materialName: r.materialName, materialGroup: r.materialGroup, weight: Number(r.weight) })) } });
}));

/** Bale stock on hand at this client's location. */
router.get('/stock/bales', requireScope('conversions:read', 'conversions:write'), asyncHandler(async (req, res) => {
  const r = await baleReport.stockReport({ locationId: req.apiClient.locationId, material: req.query.material });
  return sendSuccess(res, { message: 'Bale stock.', data: { items: r.items || r.rows || r } });
}));

/** The conversions this location has recorded, newest first. */
router.get('/conversions', requireScope('conversions:read', 'conversions:write'), asyncHandler(async (req, res) => sendSuccess(res, {
  message: 'Conversions.', data: { items: await conversion.listConversions({}, req) },
})));

/** One conversion, by its bill number. */
router.get('/conversions/:billNo', requireScope('conversions:read', 'conversions:write'), asyncHandler(async (req, res) => {
  const list = await conversion.listConversions({}, req);
  const one = list.find((c) => c.billNo === req.params.billNo);
  if (!one) throw new AppError('No conversion with that bill number at this location.', 404);
  return sendSuccess(res, { message: 'Conversion.', data: { item: one } });
}));

/**
 * Record a conversion: loose material out, one bale material in.
 *
 * A retry must not make a second bill, so an Idempotency-Key header is required.
 * Send the same key again and the first answer comes back unchanged; send the same
 * key with a different body and it is refused, because that is a mistake in the
 * caller, not a retry.
 */
router.post('/conversions', requireScope('conversions:write'), asyncHandler(async (req, res) => {
  const idem = String(req.get('Idempotency-Key') || '').trim();
  if (!idem) throw new AppError('Send an Idempotency-Key header, so a retry cannot record the conversion twice.', 400);
  if (idem.length > 80) throw new AppError('Idempotency-Key is too long (most 80 characters).', 400);

  const body = { toMaterial: req.body?.toMaterial, items: req.body?.items, allowShortage: !!req.body?.allowShortage };
  const reqHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

  const [[seen]] = await pool.query(
    'SELECT req_hash AS h, res_status AS s, res_body AS b FROM wms_api_idempotency WHERE client_id = ? AND idem_key = ? LIMIT 1',
    [req.apiClient.id, idem]
  );
  if (seen) {
    if (seen.h !== reqHash) throw new AppError('That Idempotency-Key was already used for a different conversion.', 409);
    return res.status(seen.s).json(JSON.parse(seen.b));
  }

  const made = await conversion.createConversion(body, req);
  const payload = { success: true, message: 'Conversion recorded.', data: { item: made } };

  await pool.query(
    'INSERT IGNORE INTO wms_api_idempotency (client_id, idem_key, endpoint, req_hash, res_status, res_body) VALUES (?, ?, ?, ?, ?, ?)',
    [req.apiClient.id, idem, 'POST /api/v1/conversions', reqHash, 201, JSON.stringify(payload)]
  );
  await recordAudit({
    req, module: 'api', action: 'conversion_created',
    summary: `${req.apiClient.name} recorded conversion ${made.billNo} (${made.weight} kg to ${made.toMaterial})`,
    recordType: 'wms_trans_bale_conversions', recordId: String(made.id), recordLabel: made.billNo,
  }).catch(() => {});

  return res.status(201).json(payload);
}));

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
 .note{background:#eff6ff;border-left:3px solid #2563eb;padding:10px 14px;border-radius:0 6px 6px 0;margin:14px 0}
</style></head><body>
<header><h1>Claritas WMS &mdash; API v1</h1>
<p>For another application of ours. Machine access by API key.</p></header><main>
<div class="note"><b>Every call needs a key.</b> Send it as <code>X-API-Key: wmsk_&hellip;</code>.
A key belongs to one godown, and every call is pinned to it. Ask the WMS administrator for a key; it is shown once.</div>
<h2>Shape of every answer</h2>
<pre>{ "success": true, "message": "Conversion recorded.", "data": { ... } }</pre>
<p>A failure has <code>success: false</code> and a <code>message</code> meant to be read by a person. The HTTP status carries the kind:
400 the request is wrong, 401 the key is missing or dead, 403 the key lacks that scope, 404 not here,
409 it clashes with what is already stored, 429 too many calls, 503 busy &mdash; retry.</p>
<h2>Endpoints</h2>
<table><tr><th>Method</th><th>Path</th><th>What it does</th></tr>
<tr><td class="m">GET</td><td>/api/v1/whoami</td><td>Checks the key and reports the location and scopes. Start here.</td></tr>
<tr><td class="m">GET</td><td>/api/v1/materials</td><td>What may be converted, and the bale materials it may become.</td></tr>
<tr><td class="m">GET</td><td>/api/v1/stock/loose</td><td>Loose stock on hand &mdash; what there is to convert.</td></tr>
<tr><td class="m">GET</td><td>/api/v1/stock/bales</td><td>Bale stock on hand.</td></tr>
<tr><td class="m">GET</td><td>/api/v1/conversions</td><td>The conversions recorded here, newest first.</td></tr>
<tr><td class="m">GET</td><td>/api/v1/conversions/{billNo}</td><td>One conversion.</td></tr>
<tr><td class="m">POST</td><td>/api/v1/conversions</td><td>Records a conversion. Needs <code>Idempotency-Key</code>.</td></tr>
</table>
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
