/** WMS Trans > Setting > WMS Configuration API calls. */
import { api } from '../../../services/api';

export const CONFIGURATION_ENDPOINT = '/wms-trans/configuration';

export const configurationService = {
  async update(id, payload) {
    const { data } = await api.put(`${CONFIGURATION_ENDPOINT}/${id}`, payload);
    return data.data.item;
  },
  async remove(id) {
    await api.delete(`${CONFIGURATION_ENDPOINT}/${id}`);
  },
};
