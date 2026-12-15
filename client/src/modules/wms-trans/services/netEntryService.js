/** WMS Trans > Masters > NetEntry Mapping API calls. */
import { api } from '../../../services/api';

export const NET_ENTRY_ENDPOINT = '/wms-trans/net-entry-items';

export const netEntryService = {
  async items() { return (await api.get('/wms-trans/items')).data.data.items; },
  async create(payload) { return (await api.post(NET_ENTRY_ENDPOINT, payload)).data.data.item; },
  async remove(id) { await api.delete(`${NET_ENTRY_ENDPOINT}/${id}`); },
};
