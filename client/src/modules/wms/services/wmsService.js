/** WMS API calls. WMS screens get data ONLY through here. */
import { api } from '../../../services/api';

const unwrap = (res) => res.data.data;

export const wmsService = {
  meta: () => api.get('/wms/meta').then(unwrap),
  listTxns: (params = {}) => api.get('/wms/txns', { params }).then(unwrap),
  getTxn: (id) => api.get(`/wms/txns/${id}`).then(unwrap),
  createTxn: (payload) => api.post('/wms/txns', payload).then(unwrap),
  confirmTxn: (id) => api.post(`/wms/txns/${id}/confirm`).then(unwrap),
  cancelTxn: (id) => api.post(`/wms/txns/${id}/cancel`).then(unwrap),
  stock: (params = {}) => api.get('/wms/stock', { params }).then(unwrap),
  summary: (params = {}) => api.get('/wms/reports/summary', { params }).then(unwrap),
};

export const kg = (n) => (n == null || Number.isNaN(Number(n)) ? '' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
export const money = (n) => (n == null || Number.isNaN(Number(n)) ? '' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const dateTime = (t) => (t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '');
