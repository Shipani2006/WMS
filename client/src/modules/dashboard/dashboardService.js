/** Dashboard API call. The answer is checked by normalise before the page sees it. */
import { api } from '../../services/api';
import { normalise } from './dashboardData';

export { normalise };

export const dashboardService = {
  /** @param {AbortSignal} [signal] so a page left before the answer arrives drops it. */
  async get(signal) {
    const { data } = await api.get('/wms-trans/dashboard', { signal });
    return normalise(data?.data);
  },
};
