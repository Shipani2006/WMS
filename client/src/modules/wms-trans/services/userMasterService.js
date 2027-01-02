/** WMS Trans > Setting > User Master API calls. */
import { api } from '../../../services/api';

export const USER_MASTER_ENDPOINT = '/wms-trans/user-master';

export const userMasterService = {
  async locations() {
    const { data } = await api.get('/wms-trans/locations');
    return data.data.items;
  },
  async create(payload) {
    const { data } = await api.post(USER_MASTER_ENDPOINT, payload);
    return data.data.item;
  },
  async update(id, payload) {
    const { data } = await api.put(`${USER_MASTER_ENDPOINT}/${id}`, payload);
    return data.data.item;
  },
  async remove(id) {
    await api.delete(`${USER_MASTER_ENDPOINT}/${id}`);
  },
};
