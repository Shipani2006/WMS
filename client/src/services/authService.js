/**
 * Auth API calls. Responses are { success, message, data } - these helpers return `data`.
 */
import { api, tokenStorage } from './api';

export const authService = {
  /** Signs in and stores the token. Returns the user. */
  async login(username, password) {
    const { data } = await api.post('/auth/login', { username, password });
    tokenStorage.set(data.data.token);
    return data.data.user;
  },

  /** Returns the signed-in user for the stored token (throws if the token is not valid). */
  async me() {
    const { data } = await api.get('/auth/me');
    return data.data.user;
  },

  async changePassword(currentPassword, newPassword) {
    await api.post('/auth/change-password', { currentPassword, newPassword });
  },

  logout() {
    // Ask the server to cancel this token too (best effort: signing out here must work even if the server is unreachable).
    const token = tokenStorage.get();
    if (token) api.post('/auth/logout', null, { headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    tokenStorage.clear();
  },

  hasToken() {
    return Boolean(tokenStorage.get());
  },
};

export default authService;
