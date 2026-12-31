import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import DispatchButton from './DispatchButton';
import WeighmentSlip from './WeighmentSlip';
import { wmsService } from './wmsService';
import { getErrorMessage } from '../../services/api';
import { useHistory } from './useHistory';
import { BillMarks, newToken, PhotoBoxes, usePhotos, useStation, withPhotos } from './weighbridge';
import { useAuth } from '../../context/AuthContext';
import './wms.css';

const EMPTY = { saleOrderId: '', vehicleNumber: '', weighType: 'Empty', weighbridge: 'Weighment One', weight: 0, ewayBillNo: '', remarks: '' };

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB').replaceAll('/', '-') : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB') : '');

export default function SalesOrderEntry() {
  const [orders, setOrders] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [gross, setGross] = useState(0);
  const [tare, setTare] = useState(0);
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState(null);
  const [weighedAt, setWeighedAt] = useState({}); // when each weight was read: In / Out time on the bill
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [printing, setPrinting] = useState(false);

  const canCorrect = ['admin', 'head', 'supervisor'].includes(useAuth().user?.role);
  const { station, picker, locationId } = useStation();
  const [token, setToken] = useState(newToken); // ties the readings of this entry to its bill
  const photos = usePhotos(token, station);
  const [printBill, setPrintBill] = useState(null); // the saved bill with its photos inside

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fail = (text) => setMsg({ type: 'error', text });
  const { history, q, setQ, loadHistory } = useHistory('sale');
  const loadOrders = useCallback(() => wmsService.saleOrders().then(setOrders).catch(() => fail('Could not load the sale orders.')), []);

  useEffect(() => {
    wmsService.options().then((o) => { setMaterials(o.materials); }).catch(() => fail('Could not load the lists.'));
    loadOrders();
  }, [loadOrders]);

  const order = useMemo(() => orders.find((o) => String(o.id) === String(form.saleOrderId)), [orders, form.saleOrderId]);
  const orderMaterials = useMemo(() => (order ? order.items.filter((i) => i.materialId) : []), [order]);
  const materialWeight = gross > 0 && tare > 0 && gross > tare ? gross - tare : 0;
  // The order says what is being sold, so the Material box is not a choice: it
  // shows the next line of the order that has not been weighed in yet, and Add
  // takes that one. An order with one line simply shows that line throughout.
  const nextMaterial = useMemo(
    // a line already delivered in full is not offered again
    () => orderMaterials.find((x) => !(Number(x.qty) > 0 && x.balance === 0) && !items.some((it) => String(it.orderMaterialId) === String(x.materialId))) || null,
    [orderMaterials, items]
  );
  // Load or Empty is not the operator's choice: a bill needs both weighings, so
  // the screen shows whichever has not been read yet. The order's own Type, when
  // Zoho Books carries one, decides which leg is taken first.
  // A sale starts with the empty lorry on the bridge, so the first reading is the
  // Tare; the Gross is taken once it is loaded. Books decides only if it says so.
  const nextLeg = gross > 0 && tare === 0 ? 'Empty'
    : tare > 0 && gross === 0 ? 'Load'
    : (order?.weighType || 'Empty');
  const locked = Boolean(saved);
  const confirmed = saved?.status === 'confirmed';

  const run = useRef(0); // changes whenever the entry does, so a late scale reading is dropped
  const clear = () => { run.current += 1; photos.reset(); setToken(newToken()); setWeighedAt({}); setForm(EMPTY); setGross(0); setTare(0); setItems([]); setSaved(null); setMsg(null); };

  // The read-only leg is what the rest of the screen works from.
  useEffect(() => { setForm((f) => (f.weighType === nextLeg ? f : { ...f, weighType: nextLeg })); }, [nextLeg]);

  const getWeight = async () => {
    setMsg(null);
    const asked = run.current;
    if (!form.weighbridge) return fail('Select a weighbridge.');
    if (!form.weighType) return fail('Select Load or Empty first.');
    if (gross && tare) return fail('Both weights are already taken. Press Clear to weigh again.');
    photos.take(form.weighbridge, form.weighType);
    try {
      const r = await wmsService.reading(form.weighbridge, form.weighType === 'Empty' ? gross : 0, form.weighType === 'Load' ? tare : 0, form.weighType, token, station);
      if (asked !== run.current) return undefined;
      setWeighedAt((t) => ({ ...t, [form.weighType]: new Date().toISOString() }));
      setForm((f) => ({ ...f, weight: r.weight }));
      if (form.weighType === 'Load') setGross(r.weight); else setTare(r.weight);
      if (r.simulated) fail('No weighbridge is connected: this is a TEST weight, not a real reading.');
    } catch (e) {
      fail(getErrorMessage(e, 'Could not read the weighbridge.'));
    }
  };

  const addItem = async () => {
    setMsg(null);
    if (!order) return fail('Select the sale order first.');
    // a sale order line carries its own material id, so the material is found by its name
    const line = nextMaterial;
    if (!line) return fail('Every material on this sale order has been added.');
    const m = materials.find((x) => x.name.toLowerCase() === line.itemName.toLowerCase());
    if (!m) return fail(`${line.itemName} is not in the material master, so it cannot be weighed in.`);
    if (!materialWeight) return fail('Get both the Load and the Empty weight before adding a material.');
    const used = items.reduce((s, it) => s + Number(it.materialWeight || 0), 0);
    const remaining = Math.round((materialWeight - used) * 100) / 100;
    if (items.length > 0 && remaining <= 0.01) return fail('The whole net weight is already given to the materials above. Reduce the Material Weight of a row, then add the next material.');
    // an order without its own price takes the one in Material Rate Update
    let rate = Number(line.rate) || 0;
    if (!rate) {
      try { rate = Number((await wmsService.materialRate(m.id, 'Sales', order.partnerId || 0, locationId))?.rate) || 0; } catch { /* none set */ }
    }
    setItems((list) => [...list, {
      materialId: m.id, orderMaterialId: line.materialId, materialType: m.materialType, materialName: m.name, weighbridge: form.weighbridge,
      grossWeight: gross, materialWeight: items.length === 0 ? materialWeight : remaining, rate, rateAdjust: 0, moisture: 0,
    }]);
  };

  const editItem = (i, value) => setItems((list) => list.map((it, idx) => (idx === i ? { ...it, moisture: value } : it)));

  const finish = async () => {
    setMsg(null);
    if (!order) return fail('Select the sale order.');
    if (!form.vehicleNumber.trim()) return fail('Enter the vehicle number.');
    if (!gross || !tare) return fail('Get both the Load (gross) and Empty (tare) weights.');
    if (items.length === 0) return fail('Add at least one material.');
    {
      const sum = Math.round(items.reduce((s, it) => s + Number(it.materialWeight || 0), 0) * 100) / 100;
      const net = Math.round(materialWeight * 100) / 100;
      if (items.length > 1 && Math.abs(sum - net) > 0.01) return fail(`The material weights add up to ${sum} kg but the net weight is ${net} kg. Make them equal.`);
    }
    if (items.some((it) => /BALE$/.test(it.materialName) && !(Number(it.bales) > 0))) return fail('Enter the number of bales.');
    setBusy(true);
    try {
      await photos.wait(); // the photos still arriving belong on this bill
      const w = await wmsService.create({
        locationId,
        saleOrderId: order.id, vehicleNumber: form.vehicleNumber, weighbridge: form.weighbridge, photoToken: token,
        grossWeight: gross, tareWeight: tare, remarks: form.remarks, ewayBillNo: form.ewayBillNo, weighedAt: Object.values(weighedAt),
        items: items.map((it) => ({ ...it, ...(items.length === 1 ? { materialWeight } : {}), moisture: Number(it.moisture) || 0 })),
      });
      setSaved(w);
      setItems(w.items);
      setMsg({ type: 'ok', text: `Saved. Invoice number ${w.billNo}. Press Confirm to confirm the bill.` });
      loadHistory();
      loadOrders();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not save the weighment.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmBill = async () => {
    if (!saved) return fail('Finish the weighment first.');
    if (form.ewayBillNo.trim() && form.ewayBillNo.trim() !== (saved.ewayBillNo || '')) return fail('The Eway bill number is not saved yet. Press F3 to save it, or clear the box.');
    try {
      const w = await wmsService.confirm(saved.id);
      setSaved(w);
      setMsg({ type: 'ok', text: `Bill ${w.billNo} confirmed.` });
      loadHistory();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not confirm the bill.'));
    }
  };

  const print = async () => {
    if (!saved) return fail('Finish the weighment first.');
    setPrintBill(await withPhotos(saved));
    setPrinting(true);
    document.body.classList.add('wms-printing');
    setTimeout(() => {
      window.print();
      document.body.classList.remove('wms-printing');
      setPrinting(false);
    }, 250);
    return undefined;
  };

  const openRow = async (row) => {
    if (!saved && (gross || tare || items.length) && !window.confirm('The current entry is not saved. Discard it?')) return;
    try {
      const w = await wmsService.get(row.id);
      run.current += 1;
      photos.open(w.id);
      setSaved(w);
      setItems(w.items);
      setGross(Number(w.grossWeight));
      setTare(Number(w.tareWeight));
      setForm({ ...EMPTY, saleOrderId: w.saleOrderId || '', vehicleNumber: w.vehicleNumber, weighbridge: w.weighbridge, ewayBillNo: w.ewayBillNo || '', remarks: w.remarks || '', weight: Number(w.tareWeight) });
      setMsg(null);
    } catch {
      fail('Could not open that entry.');
    }
  };

  const removeRow = async (row, e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete invoice ${row.billNo}?`)) return;
    try {
      await wmsService.remove(row.id);
      if (saved?.id === row.id) clear();
      setMsg({ type: 'ok', text: `Invoice ${row.billNo} deleted.` });
      loadHistory();
      loadOrders();
    } catch (err) {
      fail(getErrorMessage(err, 'Could not delete the entry.'));
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Sales Order To Sales&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      {picker}
      <BillMarks bill={saved} />

      <div className="wbc__grid wbc__grid--so">
        {/* ---------- Entry ---------- */}
        <fieldset className="wbc__panel">
          <legend>Entry</legend>
          <fieldset className="wbc__inner" disabled={locked}>
          <div className="wbc__row">
            <label htmlFor="so-no">Sale Order No</label>
            <select id="so-no" value={form.saleOrderId} onChange={(e) => {
              // Picking the order fills the screen from what Zoho Books carries on it;
              // anything Books leaves blank keeps what the operator already chose.
              const picked = orders.find((o) => String(o.id) === String(e.target.value));
              if (items.length || gross || tare) { run.current += 1; photos.reset(); setToken(newToken()); setWeighedAt({}); setItems([]); setGross(0); setTare(0); setMsg(null); }
              setForm((f) => ({
                ...f,
                weight: 0,
                saleOrderId: e.target.value,
                vehicleNumber: picked?.vehicleNo || f.vehicleNumber,
                weighType: picked?.weighType || f.weighType,
                weighbridge: picked?.weighbridge || f.weighbridge,
                remarks: picked?.remarks || f.remarks,
              }));
            }}>
              <option value="">--Select--</option>
              {saved?.saleOrderId && !orders.some((o) => o.id === saved.saleOrderId) && <option value={saved.saleOrderId}>{saved.saleOrderNo}</option>}
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo}{'   '}{fmtDate(o.orderDate)}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="so-veh">Vehicle No</label>
            <input id="so-veh" value={form.vehicleNumber} onChange={set('vehicleNumber')} maxLength={20} />
          </div>
          <div className="wbc__row"><label>Type</label><input aria-label="Type" value="Sales" readOnly /></div>
          <div className="wbc__row"><label>Customer Name</label><input aria-label="Customer Name" value={saved?.partyName || order?.customerName || ''} readOnly /></div>
          {/* the weighing still to be taken, not a choice */}
          <div className="wbc__row"><label>Type</label><input id="so-wt" aria-label="Load or Empty" value={form.saleOrderId ? nextLeg : ''} readOnly /></div>
          {/* the bridge comes with the order */}
          <div className="wbc__row"><label>Weighment</label><input id="so-br" aria-label="Weighment" value={form.saleOrderId ? form.weighbridge : ''} readOnly /></div>
          <div className="wbc__row">
            <label htmlFor="so-mat">Material</label>
            <input id="so-mat" aria-label="Material" readOnly
              value={order ? (nextMaterial ? nextMaterial.itemName : 'All order items added') : ''} />
          </div>
          <div className="wbc__row"><label>Weight</label><output className="wbc__big">{form.weight ? fmt(form.weight) : ''}</output></div>
          </fieldset>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" disabled={busy} onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--lime" data-key="F1" disabled={locked} onClick={getWeight}>Get Weight</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F2" disabled={locked} onClick={addItem}>Add</button>
          </div>
        </fieldset>

        {/* ---------- Bill ---------- */}
        <div className="wbc__panel">
          <div className="wbc__billfields">
            <div className="wbc__row"><label>Bill No</label><input aria-label="Bill No" value={saved?.billNo || ''} readOnly /></div>
            <div className="wbc__row"><label>No of Items</label><input aria-label="No of Items" value={items.length} readOnly /></div>
            <div className="wbc__row">
              <label htmlFor="so-eway">Eway Bill No</label>
              <input id="so-eway" value={form.ewayBillNo} onChange={set('ewayBillNo')} maxLength={30} disabled={saved?.status === 'confirmed'} />
            </div>
            <DispatchButton bill={saved} ewayBillNo={form.ewayBillNo} onError={fail} onSaved={(w) => { setSaved(w); setMsg({ type: 'ok', text: `Eway bill and dispatch saved for ${w.billNo}.` }); }} />
            <div className="wbc__row"><label>Material Weight</label><output className="wbc__big">{fmt(saved ? saved.materialWeight : materialWeight)}</output></div>
            <div className="wbc__row"><label>Gross Weight</label><output className="wbc__big">{fmt(gross)}</output></div>
            <div className="wbc__row"><label>Tar Weight</label><output className="wbc__big">{tare ? fmt(tare) : ''}</output></div>
          </div>
          <PhotoBoxes shots={photos.shots} />
          {photos.note && !saved && <p className="wbc__camnote">{photos.note}</p>}
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F7" onClick={print}>Weighment Print</button>
            {canCorrect && <button type="button" className="wbc__btn wbc__btn--blue" data-key="Ctrl+G" disabled={!saved || confirmed} onClick={confirmBill}>Confirm</button>}
            <button type="button" className="wbc__btn wbc__btn--red" data-key="F9" disabled={locked || busy} onClick={finish}>{busy ? 'Saving…' : 'Finish'}</button>
          </div>
        </div>

        {/* ---------- Sale order item list ---------- */}
        <div className="wbc__panel">
          <div className="wbc__legend">Sale order Item List</div>
          <div className="wbc__tablewrap wbc__tablewrap--tall">
            <table className="wbc__table">
              <thead><tr><th>ItemName</th><th>Qty</th><th>Delivered</th><th>Balance</th><th>Rate</th></tr></thead>
              <tbody>
                {order?.items.map((it, i) => (
                  <tr key={i}><td>{it.itemName}</td><td className="wbc__num">{fmt(it.qty)}</td><td className="wbc__num">{fmt(it.delivered)}</td><td className="wbc__num">{fmt(it.balance)}</td><td className="wbc__num">{fmt(it.rate)}</td></tr>
                ))}
                {!order && <tr><td colSpan={5} className="wbc__empty">Select a sale order.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {/* ---------- Search ---------- */}
        <div className="wbc__panel wbc__search">
          <div className="wbc__legend">Search</div>
          <div className="wbc__searchbar">
            <input aria-label="Search entries" value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="button" data-key="F5" className="wbc__btn wbc__btn--blue wbc__btn--sm" onClick={() => { loadHistory(); loadOrders(); }}>Refresh</button>
          </div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>VehicleNo</th><th>InvoiceNo</th><th>InvoiceDate</th>{canCorrect && <th>Delete</th>}</tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className={saved?.id === h.id ? 'is-active' : ''} onClick={() => openRow(h)}>
                    <td>{h.vehicleNumber}</td><td>{h.billNo}</td><td>{fmtDate(h.createdAt)}</td>
                    {canCorrect && <td><button type="button" className="wbc__icon" aria-label="Delete bill" disabled={h.status === 'confirmed'} onClick={(e) => removeRow(h, e)}><Trash2 size={13} aria-hidden="true" /></button></td>}
                  </tr>
                ))}
                {history.length === 0 && <tr><td colSpan={4} className="wbc__empty">{q ? 'No matching bill.' : 'No entries yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="wbc__remarks">
            <label htmlFor="so-rem">Remarks</label>
            <textarea id="so-rem" value={form.remarks} onChange={set('remarks')} maxLength={500} disabled={locked} />
          </div>
        </div>
      </div>

      {/* ---------- Details ---------- */}
      <div className="wbc__details">
        <div className="wbc__legend">Details</div>
        <div className="wbc__tablewrap">
          <table className="wbc__table">
            <thead>
              <tr><th>Sno</th><th>Material Name</th><th>Material Type</th><th>Weighment Name</th><th>Gross Weight</th><th>Material Weight</th><th>Bales</th><th>Moisture</th><th>Print</th><th>Add</th><th>SubItem</th><th>Delete</th></tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id || i}>
                  <td>{i + 1}</td><td>{it.materialName}</td><td>{it.materialType}</td><td>{it.weighbridge}</td>
                  <td>{fmt(it.grossWeight)}</td><td>{locked || items.length === 1 ? fmt(locked ? it.materialWeight : materialWeight) : <input type="number" min="0" step="0.01" value={it.materialWeight} aria-label="Material weight" onChange={(e) => setItems((l) => l.map((x, idx) => (idx === i ? { ...x, materialWeight: e.target.value } : x)))} />}</td>
                  <td>{/BALE$/.test(it.materialName) && (locked ? fmt(it.bales) : <input type="number" min="1" step="1" value={it.bales ?? ''} aria-label="Bales" onChange={(e) => setItems((l) => l.map((x, idx) => (idx === i ? { ...x, bales: e.target.value } : x)))} />)}</td>
                  <td>{locked ? fmt(it.moisture) : <input type="number" min="0" step="0.01" value={it.moisture} aria-label="Moisture" onChange={(e) => editItem(i, e.target.value)} />}</td>
                  <td><button type="button" className="wbc__link wbc__link--blue" disabled={!saved} onClick={print}>Print</button></td>
                  <td /><td />
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Delete row" onClick={() => setItems((l) => { const rest = l.filter((_, idx) => idx !== i); return rest.length === 1 ? [{ ...rest[0], materialWeight }] : rest; })}><Trash2 size={13} aria-hidden="true" /></button>}</td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={12} className="wbc__empty">No materials added.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {printing && saved && <WeighmentSlip bill={printBill || saved} />}
    </div>
  );
}
