/** WMS Trans > Masters > Bale User Mapping API calls. */
import { api } from '../../../services/api';

export const BALE_USERS_ENDPOINT = '/wms-trans/bale-users';

export const baleUserService = {
  async locations() { return (await api.get('/wms-trans/locations')).data.data.items; },
  async create(payload) { return (await api.post(BALE_USERS_ENDPOINT, payload)).data.data.item; },
  async update(id, payload) { return (await api.put(`${BALE_USERS_ENDPOINT}/${id}`, payload)).data.data.item; },
  async remove(id) { await api.delete(`${BALE_USERS_ENDPOINT}/${id}`); },
};
