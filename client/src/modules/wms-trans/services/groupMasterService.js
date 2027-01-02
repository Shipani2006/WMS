/** WMS Trans > Masters > Group Master API calls. */
import { api } from '../../../services/api';

export const GROUPS_ENDPOINT = '/wms-trans/groups';

export const groupMasterService = {
  async create(payload) { return (await api.post(GROUPS_ENDPOINT, payload)).data.data.item; },
  async update(id, payload) { return (await api.put(`${GROUPS_ENDPOINT}/${id}`, payload)).data.data.item; },
  async remove(id) { await api.delete(`${GROUPS_ENDPOINT}/${id}`); },
};
