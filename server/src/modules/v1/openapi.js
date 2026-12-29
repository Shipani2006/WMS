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
    description: 'Machine access to Claritas WMS for another application of ours. '
      + 'A conversion recorded here appears in the Bale Conversion Report, the Stock Report and Delete Bale, '
      + 'under the same rules as the Conversion screen in WMS.',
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
