/** Dashboard API call. */
import { api } from '../../services/api';

export const dashboardService = {
  async get(params) {
    const { data } = await api.get('/wms-trans/dashboard', { params });
    return data.data;
  },
  async locations() {
    const { data } = await api.get('/wms-trans/locations');
    return data.data.items;
  },
};
