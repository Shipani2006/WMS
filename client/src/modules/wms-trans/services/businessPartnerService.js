/** WMS Trans > Masters > Business Partner API calls. */
import { api } from '../../../services/api';

export const PARTIES_ENDPOINT = '/wms-trans/business-partners';

export const businessPartnerService = {
  async locations() { return (await api.get('/wms-trans/locations')).data.data.items; },
  async partyTypes() { return (await api.get('/wms-trans/party-types')).data.data.items; },
  async create(payload) { return (await api.post(PARTIES_ENDPOINT, payload)).data.data.item; },
  async update(id, payload) { return (await api.put(`${PARTIES_ENDPOINT}/${id}`, payload)).data.data.item; },
  async remove(id) { await api.delete(`${PARTIES_ENDPOINT}/${id}`); },
};
