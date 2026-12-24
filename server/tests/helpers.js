export const BASE = process.env.API_URL || 'http://localhost:5100/api';
export async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, json };
}
/** Signs in once with TEST_USER / TEST_PASSWORD (never stored in the repo). Returns a token, or null. */
let cached;
export async function login() {
  if (cached !== undefined) return cached;
  const { TEST_USER, TEST_PASSWORD } = process.env;
  if (!TEST_USER || !TEST_PASSWORD) return (cached = null);
  const r = await call('POST', '/auth/login', { body: { username: TEST_USER, password: TEST_PASSWORD } });
  return (cached = r.json?.data?.token || null);
}
export const iso = (d) => d.toISOString().slice(0, 10);
