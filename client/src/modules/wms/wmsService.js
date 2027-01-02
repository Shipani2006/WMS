import { api } from '../../services/api';

const unwrap = (res) => res.data.data;

// Deleting something whose stock is already used is stopped by the server; the person can insist.
const removeChecked = (url) => api.delete(url).then(unwrap).catch((e) => {
  const short = e.response?.status === 409 && e.response.data?.data?.shortage;
  if (short && window.confirm(`${e.response.data.message}\n\nStock will go below zero. Delete anyway?`)) return api.delete(`${url}?force=1`).then(unwrap);
  throw e;
});

export const wmsService = {
  options: () => api.get('/wms/options').then(unwrap),
  partners: (kind, q, locationId) => api.get('/wms/partners', { params: { kind, q, locationId } }).then(unwrap),
  deleteBaleScan: (id) => api.delete(`/wms/bales/${id}`).then(unwrap),
  billByNumber: (billNo) => api.get('/wms/weighments/by-number', { params: { billNo } }).then(unwrap),
  // inline=1 embeds the bytes, so the print has them without a second fetch
  billPhotos: (id, inline = false) =>
    api.get(`/wms/weighments/${id}/photos`, { params: inline ? { inline: 1 } : {} }).then(unwrap),
  cameras: (bridge, station = '') => api.get('/wms/weighbridge/cameras', { params: { bridge, station } }).then(unwrap),
  stations: () => api.get('/wms/weighbridge/stations').then(unwrap),
  // the photos of one weighing, asked for beside the weight so a slow camera never delays it
  capture: (bridge, leg, token, station = '') => api.post('/wms/weighbridge/capture', {}, { params: { bridge, leg, token, station } }).then(unwrap),
  baleScans: (params = {}) => api.get('/wms/bales', { params }).then(unwrap),
  scanBale: (code, locationId) => api.post('/wms/bales', { code, locationId }).then(unwrap),
  baleMachines: () => api.get('/wms/bales/machines').then(unwrap),
  addBaleMachine: (machineCode, locationId) => api.post('/wms/bales/machines', { machineCode, locationId }).then(unwrap),
  // A picture chosen by hand. Sent as the raw body: one file, so there is
  // nothing to wrap in a form.
  uploadPhoto: (token, leg, camera, file, bridge = '') =>
    api.post(`/wms/weighbridge/photo/${token}/${leg}/${camera}`, file, {
      params: { bridge },
      headers: { 'content-type': file.type },
    }).then(unwrap),
  // token and leg let the server tell, at Finish, a weight that was read from one that was typed
  reading: (bridge, below = 0, above = 0, leg = '', token = '', station = '') => api.get('/wms/weighbridge/reading', { params: { bridge, below, above, leg, token, station } }).then(unwrap),
  // the rate already set for this material in WMS Trans > Masters > Material Rate Update
  materialRate: (itemId, transactionType = 'Purchase', partnerId = 0, locationId) =>
    api.get('/wms/material-rate', { params: { itemId, transactionType, partnerId, locationId } }).then(unwrap),
  list: (q = '', kind = '') => api.get('/wms/weighments', { params: { q, kind } }).then(unwrap),
  saleOrders: () => api.get('/wms/sale-orders').then(unwrap),
  addSaleOrder: (payload) => api.post('/wms/sale-orders', payload).then(unwrap),
  deleteSaleOrder: (id) => api.delete(`/wms/sale-orders/${id}`).then(unwrap),
  confirm: (id) => api.patch(`/wms/weighments/${id}/confirm`).then(unwrap),
  remove: (id) => removeChecked(`/wms/weighments/${id}`),
  get: (id) => api.get(`/wms/weighments/${id}`).then(unwrap),
  // A sale of more than the stock on hand comes back as 409 with the shortage; the person decides whether to save it anyway.
  create: (payload) => api.post('/wms/weighments', payload).then(unwrap).catch((e) => {
    const d = e.response?.data;
    if (e.response?.status === 409 && d?.data?.shortage && window.confirm(`${d.message}\n\nSave the bill anyway?`)) {
      return api.post('/wms/weighments', { ...payload, allowShortage: true }).then(unwrap);
    }
    throw e;
  }),
  dispatch: (id, payload) => api.patch(`/wms/weighments/${id}/dispatch`, payload).then(unwrap),
  // Load Sheet
  loadSheets: (params = {}) => api.get('/wms/load-sheets', { params }).then(unwrap),
  addLoadSheet: (payload) => api.post('/wms/load-sheets', payload).then(unwrap),
  updateLoadSheet: (id, payload) => api.put(`/wms/load-sheets/${id}`, payload).then(unwrap),
  deleteLoadSheet: (id) => api.delete(`/wms/load-sheets/${id}`).then(unwrap),
  // Van
  vans: (all = false) => api.get('/wms/van/vans', { params: all ? { all: '1' } : {} }).then(unwrap),
  addVan: (payload) => api.post('/wms/van/vans', payload).then(unwrap),
  updateVan: (id, payload) => api.put(`/wms/van/vans/${id}`, payload).then(unwrap),
  deleteVan: (id) => api.delete(`/wms/van/vans/${id}`).then(unwrap),
  vanOptions: () => api.get('/wms/van/options').then(unwrap),
  vanOrders: (params = {}) => api.get('/wms/van/orders', { params }).then(unwrap),
  addVanOrder: (payload) => api.post('/wms/van/orders', payload).then(unwrap),
  updateVanOrder: (id, payload) => api.put(`/wms/van/orders/${id}`, payload).then(unwrap),
  deleteVanOrder: (id) => api.delete(`/wms/van/orders/${id}`).then(unwrap),
  vanBilling: (id) => api.post(`/wms/van/orders/${id}/billing`).then(unwrap),
  vanSheets: (params = {}) => api.get('/wms/van/sheets', { params }).then(unwrap),
  vanSheet: (id) => api.get(`/wms/van/sheets/${id}`).then(unwrap),
  saveVanSheet: (id, payload) => api.put(`/wms/van/sheets/${id}`, payload).then(unwrap),
  revokeVanSheet: (id) => removeChecked(`/wms/van/sheets/${id}`),
  vanDetailReport: (params = {}) => api.get('/wms/van/reports/detail', { params }).then(unwrap),
  vanMonthlyReport: (params = {}) => api.get('/wms/van/reports/monthly', { params }).then(unwrap),
  // Conversion (loose -> bale)
  conversionOptions: () => api.get('/wms/conversions/options').then(unwrap),
  conversions: () => api.get('/wms/conversions').then(unwrap),
  convert: (payload) => api.post('/wms/conversions', payload).then(unwrap),
  deleteConversion: (id) => removeChecked(`/wms/conversions/${id}`),
  // Stock Available For Sale
  stockOptions: () => api.get('/wms/stock/options').then(unwrap),
  stockLoose: (params) => api.get('/wms/stock/loose', { params }).then(unwrap),
  stockBale: (params) => api.get('/wms/stock/bale', { params }).then(unwrap),
};
