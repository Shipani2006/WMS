/** API calls for Setting > API Keys. */
import { api } from '../../../services/api';

export const API_KEYS_ENDPOINT = '/api-keys';

export const apiKeyService = {
  async locations() { return (await api.get('/wms-trans/locations')).data.data.items; },
  async create(payload) { return (await api.post(API_KEYS_ENDPOINT, payload)).data.data; },
  async revoke(id) { await api.delete(`${API_KEYS_ENDPOINT}/${id}`); },
};
