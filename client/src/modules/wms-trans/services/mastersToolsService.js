/** API calls for Masters > Refresh, Material Rate Update, Update Bill Status and Update Bill No. */
import { api } from '../../../services/api';

export const BILLS_ENDPOINT = '/wms-trans/bills';

export const mastersToolsService = {
  async locations() { return (await api.get('/wms-trans/locations')).data.data.items; },

  async lastRefresh() { return (await api.get('/wms-trans/refresh')).data.data.last; },
  async refresh() { return (await api.post('/wms-trans/refresh')).data.data.last; },

  async partners(params) { return (await api.get('/wms-trans/material-rates/partners', { params })).data.data.items; },
  async rates(params) { return (await api.get('/wms-trans/material-rates', { params })).data.data.items; },
  async saveRates(payload) { return (await api.put('/wms-trans/material-rates', payload)).data.data; },
  async uploadRates(params, file) {
    return (await api.post('/wms-trans/material-rates/upload', file, { params, headers: { 'Content-Type': 'application/octet-stream' } })).data.data;
  },
  async copyRates(payload) { return (await api.post('/wms-trans/material-rates/copy', payload)).data.data; },

  async revokeBills(ids) { return (await api.post(`${BILLS_ENDPOINT}/revoke`, { ids })).data.data; },
  async updateBillNo(id, payload) { return (await api.put(`${BILLS_ENDPOINT}/${id}/bill-no`, payload)).data.data.item; },
};

export const reportService = {
  /** Bills of a date range: { items, truncated }. */
  async bills(params) { return (await api.get('/wms-trans/reports/bills', { params })).data.data; },
};

/** Downloads an Excel file from the server and saves it with the name the server gives. */
export async function downloadFile(url, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="?([^";]+)"?/.exec(res.headers['content-disposition'] || '')?.[1] || 'download.xlsx';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(res.data);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** The server answers a failed download with JSON inside a blob; this reads its message. */
export async function blobErrorMessage(e, fallback) {
  try { return JSON.parse(await e.response.data.text()).message || fallback; } catch { return fallback; }
}
