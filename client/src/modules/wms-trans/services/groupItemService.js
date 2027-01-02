/** WMS Trans > Masters > Group Item Mapping API calls. */
import { api } from '../../../services/api';

export const GROUP_ITEMS_ENDPOINT = '/wms-trans/group-items';

export const groupItemService = {
  async groups() { return (await api.get('/wms-trans/groups')).data.data.items; },
  async items() { return (await api.get('/wms-trans/items')).data.data.items; },
  async create(payload) { return (await api.post(GROUP_ITEMS_ENDPOINT, payload)).data.data.item; },
  async update(id, payload) { return (await api.put(`${GROUP_ITEMS_ENDPOINT}/${id}`, payload)).data.data.item; },
  async remove(id) { await api.delete(`${GROUP_ITEMS_ENDPOINT}/${id}`); },
};
