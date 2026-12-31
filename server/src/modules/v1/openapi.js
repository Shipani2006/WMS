/**
 * The OpenAPI description of /api/v1, served at /api/v1/openapi.json.
 * Their developer generates a client from this, so it must match the routes exactly:
 * change a route, change this in the same commit.
 */
const ok = (desc, data) => ({
  description: desc,
  content: { 'application/json': { schema: { type: 'object', properties: { success: { type: 'boolean' }, message: { type: 'string' }, data } } } },
});
const fail = (desc) => ({
  description: desc,
  content: { 'application/json': { schema: { type: 'object', properties: { success: { type: 'boolean', example: false }, message: { type: 'string' }, data: { nullable: true } } } } },
});

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'Claritas WMS - API v1',
    version: '1.0.0',
    description: 'One API for the whole of Claritas WMS - masters, weighments, stock, conversions and reports. '
      + 'A key carries scopes written as module.ACTION (masters.READ, weighments.CREATE, and so on); '
      + 'module.* gives a whole module and * gives everything. A key belongs to one godown and every '
      + 'call is pinned to it. Anything recorded here appears in the WMS screens and reports at once, '
      + 'under the same rules as the screens themselves.',
  },
  servers: [{ url: '/api/v1' }],
  security: [{ ApiKey: [] }],
  components: {
    securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
    schemas: {
      StockLine: { type: 'object', properties: { materialName: { type: 'string' }, materialGroup: { type: 'string' }, weight: { type: 'number' } } },
      Conversion: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, billNo: { type: 'string', example: 'BH/ASM/2627/0007' },
          billDate: { type: 'string', format: 'date' }, fromMaterial: { type: 'string' },
          toMaterial: { type: 'string' }, weight: { type: 'number' },
        },
      },
      NewConversion: {
        type: 'object', required: ['toMaterial', 'items'],
        properties: {
          toMaterial: { type: 'string', description: 'A bale material. See GET /materials.', example: '1100-LOCAL BOX BALE' },
          items: {
            type: 'array', minItems: 1, maxItems: 100,
            items: { type: 'object', required: ['materialName', 'weight'], properties: { materialName: { type: 'string' }, weight: { type: 'number', minimum: 0.01 } } },
          },
          allowShortage: { type: 'boolean', default: false, description: 'Record it even when the loose stock on hand is less than the weight given.' },
        },
      },
    },
  },
  paths: {
    '/locations': { get: { summary: 'The godowns, and which one this key is for', responses: { 200: ok('Locations', { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, code: { type: 'string' }, isYours: { type: 'boolean' } } } } } }) } } },
    '/partners': {
      get: {
        summary: 'Vendors or customers',
        parameters: [
          { name: 'kind', in: 'query', schema: { type: 'string', enum: ['vendor', 'customer'] } },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Part of the name.' },
        ],
        responses: { 200: ok('Partners', { type: 'object', properties: { items: { type: 'array', items: { type: 'object' } } } }) },
      },
    },
    '/options': { get: { summary: 'Everything a weighment entry needs', responses: { 200: ok('Options', { type: 'object' }) } } },
    '/weighments': {
      get: {
        summary: 'Bills of this godown, newest first',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Part of the bill or vehicle number.' },
          { name: 'kind', in: 'query', schema: { type: 'string', enum: ['sale', 'net', 'gross'] } },
        ],
        responses: { 200: ok('Weighments', { type: 'object', properties: { items: { type: 'array', items: { type: 'object' } } } }) },
      },
      post: {
        summary: 'Record a finished weighment',
        parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 80 } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
        responses: { 201: ok('Saved, with the bill number issued', { type: 'object' }), 400: fail('Something in the request is wrong'), 409: fail('That Idempotency-Key was used with a different request') },
      },
    },
    '/weighments/{id}': {
      get: {
        summary: 'One bill with its materials',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: ok('The weighment', { type: 'object' }), 404: fail('Not at this godown') },
      },
    },
    '/sale-orders': { get: { summary: 'Sale orders waiting', parameters: [{ name: 'all', in: 'query', schema: { type: 'string', enum: ['1'] }, description: 'Include closed orders.' }], responses: { 200: ok('Sale orders', { type: 'object' }) } } },
    '/reports/bills': {
      get: {
        summary: 'Bills between two dates',
        parameters: [
          { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'billNo', in: 'query', schema: { type: 'string' } },
          { name: 'vehicleNo', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: ok('Bills', { type: 'object' }), 400: fail('The dates are missing or the wrong way round') },
      },
    },
    '/reports/bills/{billNo}/legs': {
      get: {
        summary: 'Every weighing of one bill',
        parameters: [{ name: 'billNo', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: ok('The legs', { type: 'object' }), 404: fail('Not at this godown') },
      },
    },
    '/reports/activity': {
      get: {
        summary: 'One line per weighing, across a date range',
        parameters: [
          { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: ok('Activity', { type: 'object' }) },
      },
    },
    '/reports/partywise': {
      get: {
        summary: 'Purchases by vendor and material',
        parameters: [
          { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: ok('Party-wise purchases', { type: 'object' }) },
      },
    },
    '/whoami': { get: { summary: 'Check the key', responses: { 200: ok('The key, its location and its scopes', { type: 'object', properties: { client: { type: 'string' }, locationId: { type: 'integer' }, scopes: { type: 'array', items: { type: 'string' } } } }), 401: fail('No key, or the key is dead') } } },
    '/materials': { get: { summary: 'Materials that may be converted, and the bale materials', responses: { 200: ok('Materials', { type: 'object', properties: { loose: { type: 'array', items: { type: 'object' } }, bale: { type: 'array', items: { type: 'string' } } } }) } } },
    '/stock/loose': {
      get: {
        summary: 'Loose stock on hand at this key\'s location',
        parameters: [{ name: 'asOf', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Stock as on this date. Today when left out.' }],
        responses: { 200: ok('Loose stock', { type: 'object', properties: { items: { type: 'array', items: { $ref: '#/components/schemas/StockLine' } } } }) },
      },
    },
    '/stock/bales': {
      get: {
        summary: 'Bale stock on hand at this key\'s location',
        parameters: [{ name: 'material', in: 'query', schema: { type: 'string' } }],
        responses: { 200: ok('Bale stock', { type: 'object', properties: { items: { type: 'array', items: { type: 'object' } } } }) },
      },
    },
    '/conversions/options': {
      get: {
        summary: 'Both boxes of a conversion screen in one call: what is on the floor here, and what it may be baled into',
        responses: { 200: ok('Conversion options', { type: 'object', properties: {
          fromMaterials: { type: 'array', description: 'Only materials with stock on the floor here', items: { type: 'object', properties: { materialName: { type: 'string' }, available: { type: 'number', description: 'kg' } } } },
          toMaterials: { type: 'array', description: 'The bale materials this application knows', items: { type: 'string' } },
        } }) },
      },
    },
    '/conversions/{id}': {
      delete: {
        summary: 'Take a conversion back out: the bales it made leave the stock again',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: ok('Removed'),
          403: fail('This key may not remove conversions'),
          404: fail('No conversion with that id at this location'),
          409: fail('Its bales have already been sold or billed, so it cannot be taken back'),
        },
      },
    },
    '/bales': {
      get: { summary: 'Bale stickers scanned at this location, newest first', responses: { 200: ok('Scanned bales', { type: 'object', properties: { items: { type: 'array', items: { type: 'object' } } } }) } },
      post: {
        summary: 'Read a bale sticker. The bale terminal prints it; this only reads it',
        parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 80 } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['code'], properties: { code: { type: 'string', minLength: 40, maxLength: 40, description: 'The 40 characters of the QR, exactly as the scanner read them' } } } } } },
        responses: {
          201: ok('Added'),
          400: fail('Not 40 characters, not a real date or time, not a plain weight, an unregistered machine, or a material that is not in the Item Master'),
          403: fail('This key may not scan bales'),
          409: fail('That sticker is already scanned, or the machine belongs to another godown'),
        },
      },
    },
    '/bales/{id}': {
      delete: {
        summary: 'Remove a sticker scanned by mistake, so it can be scanned again',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: ok('Removed'), 403: fail('This key may not remove bale scans'), 404: fail('No such scan at this location') },
      },
    },
    '/bales/machines': {
      get: { summary: 'The bale machines registered to this godown', responses: { 200: ok('Bale machines', { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { machineCode: { type: 'string' }, locationId: { type: 'integer' }, godown: { type: 'string' } } } } } }) } },
    },
    '/conversions': {
      get: { summary: 'Conversions recorded at this location, newest first', responses: { 200: ok('Conversions', { type: 'object', properties: { items: { type: 'array', items: { $ref: '#/components/schemas/Conversion' } } } }) } },
      post: {
        summary: 'Record a conversion: loose out, bale in',
        parameters: [{
          name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 80 },
          description: 'One per conversion, kept for every retry of it. The same key returns the first answer instead of making a second bill.',
        }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NewConversion' } } } },
        responses: {
          201: ok('Recorded, with the bill number this application issued', { type: 'object', properties: { item: { $ref: '#/components/schemas/Conversion' } } }),
          400: fail('Something in the request is wrong, or Idempotency-Key is missing'),
          403: fail('This key may not write conversions'),
          409: fail('Not enough loose stock, or that Idempotency-Key was used for a different conversion'),
          429: fail('Too many calls for this key'),
          503: fail('The stock was locked by another save. Retry.'),
        },
      },
    },
    '/conversions/{billNo}': {
      get: {
        summary: 'One conversion by bill number',
        parameters: [{ name: 'billNo', in: 'path', required: true, schema: { type: 'string' }, example: 'BH/ASM/2627/0007' }],
        responses: { 200: ok('The conversion', { type: 'object', properties: { item: { $ref: '#/components/schemas/Conversion' } } }), 404: fail('Not at this location') },
      },
    },
  },
};
