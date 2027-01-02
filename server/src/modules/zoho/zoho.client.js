/**
 * A small read-only Zoho Books client.
 *
 * Zoho's access tokens last an hour, so the refresh token is exchanged for one
 * and it is held in memory until shortly before it expires. The only write is
 * post(), used by zoho.posting.service.js when posting is switched on.
 */
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

let cached = { token: '', expiresAt: 0 };

/** True when the credentials are present; with none, the sync stays off. */
export function isConfigured() {
  const z = env.zoho;
  return Boolean(z.clientId && z.clientSecret && z.refreshToken && z.organizationId);
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.zoho.timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
    return { ok: res.ok, status: res.status, body };
  } catch (error) {
    if (error.name === 'AbortError') throw new AppError('Zoho Books did not answer in time.', 504);
    throw new AppError(`Could not reach Zoho Books: ${error.message}`, 502);
  } finally {
    clearTimeout(timer);
  }
}

/** A valid access token, refreshed when the held one is close to expiring. */
export async function accessToken() {
  if (!isConfigured()) throw new AppError('Zoho Books is not configured.', 503);
  if (cached.token && Date.now() < cached.expiresAt) return cached.token;

  const z = env.zoho;
  const params = new URLSearchParams({
    refresh_token: z.refreshToken,
    client_id: z.clientId,
    client_secret: z.clientSecret,
    grant_type: 'refresh_token',
  });
  const { ok, body } = await fetchJson(`${z.accountsDomain}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  // Zoho answers 200 with an error field when the refresh token is wrong,
  // so the body is what decides, not the status.
  if (!ok || !body.access_token) {
    throw new AppError(`Zoho Books refused the credentials: ${body.error || 'no access token returned'}`, 502);
  }
  const ttl = (Number(body.expires_in) || 3600) * 1000;
  cached = { token: body.access_token, expiresAt: Date.now() + ttl - 60_000 }; // a minute's grace
  return cached.token;
}

/** Forget the held token, so the next call fetches a fresh one. */
export function resetToken() {
  cached = { token: '', expiresAt: 0 };
}

export async function get(path, params = {}) {
  const z = env.zoho;
  const token = await accessToken();
  const qs = new URLSearchParams({ organization_id: z.organizationId, ...params });
  const { ok, status, body } = await fetchJson(`${z.apiDomain}/books/v3${path}?${qs}`, {
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
  });
  if (status === 401) { resetToken(); throw new AppError('Zoho Books rejected the token.', 502); }
  if (!ok) throw new AppError(`Zoho Books returned ${status}: ${body.message || 'unexpected answer'}`, 502);
  return body;
}

/** Create a record in Books. Needs a refresh token with the matching CREATE scope. */
export async function post(path, data) {
  const z = env.zoho;
  const token = await accessToken();
  const qs = new URLSearchParams({ organization_id: z.organizationId });
  const { ok, status, body } = await fetchJson(`${z.apiDomain}/books/v3${path}?${qs}`, {
    method: 'POST',
    headers: { Authorization: `Zoho-oauthtoken ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (status === 401) { resetToken(); throw new AppError('Zoho Books rejected the token.', 502); }
  if (!ok) throw new AppError(`Zoho Books returned ${status}: ${body.message || 'unexpected answer'}`, 502);
  return body;
}

/**
 * Sales orders, newest first, following Zoho's paging.
 * modifiedSince (YYYY-MM-DD) limits a routine pull to what has changed.
 */
export async function salesOrders({ modifiedSince = '', maxPages = 20 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const params = { page: String(page), per_page: '200', sort_column: 'date', sort_order: 'D' };
    if (modifiedSince) params.last_modified_time = modifiedSince;
    const body = await get('/salesorders', params);
    out.push(...(body.salesorders || []));
    if (!body.page_context?.has_more_page) break;
  }
  return out;
}

/** One sales order with its line items; the list call does not include them. */
export async function salesOrder(id) {
  const body = await get(`/salesorders/${encodeURIComponent(id)}`);
  return body.salesorder || null;
}
