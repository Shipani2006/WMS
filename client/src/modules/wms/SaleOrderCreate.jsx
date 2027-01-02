/** WEIGHMENT > Sale Order: make the orders that the Sales screen bills. */
import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { wmsService } from './wmsService';
import { getErrorMessage } from '../../services/api';
import { PartnerPicker } from './WeighmentEntry';
import { today } from '../wms-trans/components/dates';
import './wms.css';

const blank = () => ({ partnerId: '', partyName: '', orderDate: today(), material: '', qty: '' });
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '');

export default function SaleOrderCreate() {
  const [materials, setMaterials] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(blank);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fail = (text) => setMsg({ type: 'error', text });
  const load = useCallback(() => wmsService.saleOrders().then(setOrders).catch(() => fail('Could not load the sale orders.')), []);
  useEffect(() => {
    wmsService.options().then((o) => setMaterials(o.materials)).catch(() => fail('Could not load the lists.'));
    load();
  }, [load]);

  const clear = () => { setForm(blank()); setItems([]); setMsg(null); };

  const addItem = () => {
    setMsg(null);
    if (!form.material) return fail('Select a material.');
    if (!(Number(form.qty) > 0)) return fail('Enter the quantity in kg.');
    if (items.some((i) => i.materialName === form.material)) return fail('That material is already on the order.');
    setItems((l) => [...l, { materialName: form.material, qty: Number(form.qty), rate: Number(form.rate) || 0 }]);
    setForm((f) => ({ ...f, material: '', qty: '', rate: '' }));
  };

  const save = async () => {
    setMsg(null);
    if (!form.partnerId) return fail('Select the customer.');
    if (!items.length) return fail('Add at least one material.');
    setBusy(true);
    try {
      const so = await wmsService.addSaleOrder({ partnerId: Number(form.partnerId), orderDate: form.orderDate, items });
      clear();
      setMsg({ type: 'ok', text: `Saved. Sale order ${so.orderNo}.` });
      load();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not save the sale order.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (o) => {
    if (!window.confirm(`Delete sale order ${o.orderNo}?`)) return;
    try {
      await wmsService.deleteSaleOrder(o.id);
      setMsg({ type: 'ok', text: `Sale order ${o.orderNo} deleted.` });
      load();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not delete the sale order.'));
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Sale Order&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      <div className="wbc__grid">
        <fieldset className="wbc__panel">
          <legend>New order</legend>
          <div className="wbc__row">
            <label htmlFor="nso-party">Customer Name</label>
            <PartnerPicker id="nso-party" kind="customer" text={form.partyName}
              onText={(t) => setForm((f) => ({ ...f, partyName: t, partnerId: '' }))}
              onPick={(p) => setForm((f) => ({ ...f, partnerId: p.id, partyName: p.name }))} />
          </div>
          <div className="wbc__row"><label htmlFor="nso-date">Order Date</label><input id="nso-date" type="date" value={form.orderDate} onChange={set('orderDate')} /></div>
          <div className="wbc__row">
            <label htmlFor="nso-mat">Material</label>
            <select id="nso-mat" value={form.material} onChange={set('material')}>
              <option value="" />
              {materials.map((m) => <option key={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="wbc__row"><label htmlFor="nso-qty">Quantity (kg)</label><input id="nso-qty" type="number" min="0" step="0.01" value={form.qty} onChange={set('qty')} /></div>
          <div className="wbc__row"><label htmlFor="nso-rate">Rate per kg</label><input id="nso-rate" type="number" min="0" step="0.01" placeholder="blank = Material Rate Update" value={form.rate || ''} onChange={set('rate')} /></div>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={addItem}>Add</button>
            <button type="button" className="wbc__btn wbc__btn--red" disabled={busy} onClick={save}>{busy ? 'Saving\u2026' : 'Save Order'}</button>
          </div>
        </fieldset>

        <div className="wbc__panel">
          <div className="wbc__legend">Materials on this order</div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>Material</th><th>Qty</th><th>Rate</th><th>Delete</th></tr></thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.materialName}><td>{it.materialName}</td><td>{fmt(it.qty)}</td><td>{it.rate ? fmt(it.rate) : ''}</td>
                    <td><button type="button" className="wbc__icon" aria-label="Delete row" onClick={() => setItems((l) => l.filter((x) => x !== it))}><Trash2 size={13} aria-hidden="true" /></button></td></tr>
                ))}
                {!items.length && <tr><td colSpan={4} className="wbc__empty">No materials added.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="wbc__panel wbc__search">
          <div className="wbc__legend">Open orders</div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>Order No</th><th>Date</th><th>Customer</th><th>Materials</th><th>Delete</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}><td>{o.orderNo}</td><td>{fmtDate(o.orderDate)}</td><td>{o.customerName}</td><td>{o.items.map((i) => i.itemName).join(', ')}</td>
                    <td><button type="button" className="wbc__icon" aria-label={`Delete ${o.orderNo}`} onClick={() => remove(o)}><Trash2 size={13} aria-hidden="true" /></button></td></tr>
                ))}
                {!orders.length && <tr><td colSpan={5} className="wbc__empty">No open orders.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
