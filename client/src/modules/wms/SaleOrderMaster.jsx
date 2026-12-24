import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { wmsService } from './wmsService';
import './wms.css';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * WMS > Weighment > Sale Order: raise the order that the Sales screen then weighs against.
 * Before this screen the only sale orders were the two rows put there by migration 102, so a real
 * sale could not be started in the app at all.
 */
export default function SaleOrderMaster() {
  const [customers, setCustomers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [partyId, setPartyId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIso());
  const [itemName, setItemName] = useState('');
  const [qty, setQty] = useState('');
  const [rows, setRows] = useState([]);
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const fail = (text) => setMsg({ type: 'error', text });
  const load = useCallback(() => wmsService.saleOrders(true).then(setOrders).catch(() => fail('Could not load the sale orders.')), []);

  useEffect(() => {
    wmsService.options()
      .then((o) => {
        setCustomers((o.parties || []).filter((p) => String(p.kind).toLowerCase() === 'customer'));
        setMaterials(o.materials || []);
      })
      .catch(() => fail('Could not load the lists.'));
    load();
  }, [load]);

  const total = rows.reduce((a, r) => a + r.qty, 0);

  const clear = () => { setPartyId(''); setOrderDate(todayIso()); setItemName(''); setQty(''); setRows([]); setMsg(null); };

  const add = () => {
    setMsg(null);
    if (!itemName) return fail('Select the material.');
    const q = Number(qty);
    if (!(q > 0)) return fail('Quantity must be more than 0.');
    if (rows.some((r) => r.itemName === itemName)) return fail('That material is already on the list.');
    setRows((l) => [...l, { itemName, qty: Math.round(q * 100) / 100 }]);
    setItemName('');
    setQty('');
  };

  const dropRow = (name) => setRows((l) => l.filter((r) => r.itemName !== name));

  const save = async () => {
    setMsg(null);
    if (!partyId) return fail('Select the customer.');
    if (rows.length === 0) return fail('Add at least one material.');
    setBusy(true);
    try {
      const r = await wmsService.addSaleOrder({ partyId: Number(partyId), orderDate, items: rows });
      setMsg({ type: 'ok', text: `Saved. Order number ${r.orderNo}.` });
      clear();
      load();
    } catch (e) {
      fail(e.response?.data?.message || 'Could not save the sale order.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (o) => {
    setMsg(null);
    if (!window.confirm(`Delete sale order ${o.orderNo}?`)) return;
    try {
      await wmsService.deleteSaleOrder(o.id);
      setMsg({ type: 'ok', text: `${o.orderNo} deleted.` });
      load();
    } catch (e) {
      fail(e.response?.data?.message || 'Could not delete the order.');
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Sale Order&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      <div className="wbc__convgrid">
        <fieldset className="wbc__panel">
          <legend>Order</legend>
          <div className="wbc__row">
            <label htmlFor="so-party">Customer</label>
            <select id="so-party" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">--Select Customer--</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="so-date">Order Date</label>
            <input id="so-date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </div>
          <div className="wbc__row"><label>No Of Material</label><input aria-label="No Of Material" value={rows.length} readOnly /></div>
          <div className="wbc__row"><label>Total Qty</label><output className="wbc__big">{total ? fmt(total) : ''}</output></div>
          <div className="wbc__btns wbc__btns--left">
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--red" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : 'Save Order'}
            </button>
          </div>
        </fieldset>

        <fieldset className="wbc__panel">
          <legend>Material</legend>
          <div className="wbc__row">
            <label htmlFor="so-mat">Material</label>
            <select id="so-mat" value={itemName} onChange={(e) => setItemName(e.target.value)}>
              <option value="">Select</option>
              {materials.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="so-qty">Quantity (kg)</label>
            <input id="so-qty" type="number" min="0" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="wbc__btns wbc__btns--left">
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F2" onClick={add}>Add</button>
          </div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>Material</th><th>Qty</th><th>Remove</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.itemName}>
                    <td>{r.itemName}</td>
                    <td>{fmt(r.qty)}</td>
                    <td>
                      <button type="button" className="wbc__icon" aria-label={`Remove ${r.itemName}`} onClick={() => dropRow(r.itemName)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={3}>Nothing added yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </fieldset>
      </div>

      <div className="wbc__tablewrap">
        <table className="wbc__table">
          <thead><tr><th>Order No</th><th>Date</th><th>Customer</th><th>Materials</th><th>Status</th><th>Delete</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.orderNo}</td>
                <td>{fmtDate(o.orderDate)}</td>
                <td>{o.customerName}</td>
                <td>{(o.items || []).map((i) => `${i.itemName} ${fmt(i.qty)}`).join(', ')}</td>
                <td>{o.status}</td>
                <td>
                  <button
                    type="button"
                    className="wbc__icon"
                    aria-label={`Delete ${o.orderNo}`}
                    disabled={o.status !== 'open'}
                    onClick={() => remove(o)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td colSpan={6}>No sale orders yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
