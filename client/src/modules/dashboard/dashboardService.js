/** Dashboard API call. */
import { api } from '../../services/api';

export const dashboardService = {
  async get() {
    const { data } = await api.get('/wms-trans/dashboard');
    return data.data;
  },
};
