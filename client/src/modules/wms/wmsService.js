import { api } from '../../services/api';

const unwrap = (res) => res.data.data;

export const wmsService = {
  options: () => api.get('/wms/options').then(unwrap),
  reading: (bridge, below = 0) => api.get('/wms/weighbridge/reading', { params: { bridge, below } }).then(unwrap),
  list: (q = '', kind = '') => api.get('/wms/weighments', { params: { q, kind } }).then(unwrap),
  saleOrders: () => api.get('/wms/sale-orders').then(unwrap),
  confirm: (id) => api.patch(`/wms/weighments/${id}/confirm`).then(unwrap),
  remove: (id) => api.delete(`/wms/weighments/${id}`).then(unwrap),
  get: (id) => api.get(`/wms/weighments/${id}`).then(unwrap),
  create: (payload) => api.post('/wms/weighments', payload).then(unwrap),
  dispatch: (id, payload) => api.patch(`/wms/weighments/${id}/dispatch`, payload).then(unwrap),
};
