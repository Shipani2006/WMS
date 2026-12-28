import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui-kit';
import DispatchButton from './DispatchButton';
import WeighmentSlip from './WeighmentSlip';
import { wmsService } from './wmsService';
import { PartnerPicker } from './WeighmentEntry';
import { useHistory } from './useHistory';
import { useAuth } from '../../context/AuthContext';
import './wms.css';

const r2 = (n) => Math.round(n * 100) / 100;

/** One minus / value / plus line of the Rate Adjust popup. */
function RateSpinner({ label, value, set, min = 0 }) {
  const bump = (by) => set((v) => r2(Math.max(min, (Number(v) || 0) + by)));
  return (
    <div className="rateadj__field">
      <span className="rateadj__cap">{label}</span>
      <div className="rateadj__row">
        <button type="button" className="rateadj__btn rateadj__btn--minus" aria-label={`Decrease ${label}`}
          onClick={() => bump(-1)}>&minus;</button>
        <input className="rateadj__val" type="number" step="0.01" aria-label={label}
          value={value} onChange={(e) => set(e.target.value === '' ? 0 : Number(e.target.value))} />
        <button type="button" className="rateadj__btn rateadj__btn--plus" aria-label={`Increase ${label}`}
          onClick={() => bump(1)}>+</button>
      </div>
    </div>
  );
}

/**
 * Add Moisture/Rust popup, as the old desktop software has it: the figure is never
 * typed into the Details table — the row's + button opens this, and each deduction
 * is entered as a Type and a Weight, listed below, and kept with Save.
 */
function MoistureDialog({ row, onCancel, onSave }) {
  const [lines, setLines] = useState(Array.isArray(row.moistureLines) ? row.moistureLines : []);
  const [type, setType] = useState('');
  const [weight, setWeight] = useState('');
  const [editing, setEditing] = useState(-1); // which line the fields are editing, -1 = adding
  const [err, setErr] = useState('');
  const total = lines.reduce((t, l) => t + (Number(l.weight) || 0), 0);

  const clear = () => { setType(''); setWeight(''); setEditing(-1); setErr(''); };
  const add = () => {
    if (!type) return setErr('Choose a type.');
    if (!(Number(weight) > 0)) return setErr('Enter a weight.');
    const line = { type, weight: Number(weight) };
    setLines((l) => (editing >= 0 ? l.map((x, i) => (i === editing ? line : x)) : [...l, line]));
    clear();
  };

  return (
    <Modal title="Add Moisture/Rust" size="sm" onClose={onCancel}
      footer={<button type="button" className="wbc__btn wbc__btn--blue" onClick={() => onSave(lines, r2(total))}>Save</button>}>
      <div className="moist">
        <div className="moist__form">
          <label htmlFor="moist-type">Type</label>
          <select id="moist-type" value={type} onChange={(e) => { setType(e.target.value); setErr(''); }}>
            <option value="">--Type--</option>
            <option value="Moisture">Moisture</option>
            <option value="Rust">Rust</option>
          </select>
          <label htmlFor="moist-wt">Weight</label>
          <input id="moist-wt" type="number" min="0" step="0.01" value={weight}
            onChange={(e) => { setWeight(e.target.value); setErr(''); }} />
        </div>
        <div className="moist__actions">
          <button type="button" className="wbc__btn wbc__btn--blue" onClick={add}>{editing >= 0 ? 'Update' : 'Add'}</button>
          <button type="button" className="wbc__btn" onClick={clear}>Clear</button>
        </div>
        {err && <p className="moist__err" role="alert">{err}</p>}
        <table className="wbc__table moist__table">
          <thead><tr><th>Type</th><th>Weight</th><th>Edit</th><th>Delete</th></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{l.type}</td>
                <td className="wbc__num">{l.weight}</td>
                <td><button type="button" className="wbc__icon" aria-label={`Edit ${l.type}`}
                  onClick={() => { setType(l.type); setWeight(String(l.weight)); setEditing(i); setErr(''); }}><Pencil size={12} aria-hidden="true" /></button></td>
                <td><button type="button" className="wbc__icon" aria-label={`Delete ${l.type}`}
                  onClick={() => { setLines((x) => x.filter((_, idx) => idx !== i)); clear(); }}><Trash2 size={13} aria-hidden="true" /></button></td>
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={4} className="wbc__empty">Nothing added.</td></tr>}
          </tbody>
          {lines.length > 0 && <tfoot><tr><th>Total</th><th className="wbc__num">{r2(total)}</th><th /><th /></tr></tfoot>}
        </table>
      </div>
    </Modal>
  );
}

/**
 * Rate Adjust popup, as the old desktop software has it: the rate is never typed
 * straight into the table. It opens on the rate already set for the material, the
 * operator steps it with minus and plus, and Ok puts the figure it closes on into
 * Rate Adjust — which is then the final rate the bill is priced at.
 */
function RateAdjustDialog({ row, onCancel, onSave }) {
  const opening = Number(row.rateAdjust) || Number(row.rate) || 0;
  const [rate, setRate] = useState(opening);

  return (
    <Modal title="Rate Adjust" size="sm" onClose={onCancel}
      footer={<button type="button" className="wbc__btn wbc__btn--blue" onClick={() => onSave(r2(Number(rate) || 0))}>Ok</button>}>
      <div className="rateadj">
        <RateSpinner label="Rate (₹)" value={rate} set={setRate} />
        <p className="rateadj__final">Set for this material: <strong>₹ {r2(Number(row.rate) || 0)}</strong></p>
      </div>
    </Modal>
  );
}

const BRIDGE = 'Weighment Two';
const EMPTY = { vehicleNumber: '', locationType: 'Godown', partyId: '', partnerId: '', partyName: '', materialId: '', weight: 0, ewayBillNo: '', remarks: '' };

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB') : '');

export default function PurchaseNetEntry() {
  const [opts, setOpts] = useState({ parties: [], materials: [], netMaterials: [] });
  const [form, setForm] = useState(EMPTY);
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState(null);
  const [weighedAt, setWeighedAt] = useState({}); // when each weight was read: In / Out time on the bill
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [printing, setPrinting] = useState(''); // '' | 'weighment' | 'invoice'
  const [rateRow, setRateRow] = useState(-1); // which row's Rate Adjust popup is open
  const [moistRow, setMoistRow] = useState(-1); // which row's Add Moisture/Rust popup is open

  const canCorrect = ['admin', 'head', 'supervisor'].includes(useAuth().user?.role);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fail = (text) => setMsg({ type: 'error', text });
  const { history, q, setQ, loadHistory } = useHistory('net');

  useEffect(() => {
    wmsService.options().then(setOpts).catch(() => fail('Could not load the lists.'));
  }, []);

  // Godown -> the godown list; Van / Outside -> the Business Partner master.
  const godown = form.locationType === 'Godown';
  const parties = useMemo(() => opts.parties.filter((p) => p.kind === 'godown'), [opts.parties]);
  const total = items.reduce((s, it) => s + Number(it.materialWeight || 0), 0);
  // Material Weight mirrors the Weight box while a weight is sitting in it,
  // so both read the same figure; once the weight is added and the box is
  // cleared it falls back to the total of the materials on the bill.
  const shownWeight = Number(form.weight) > 0 ? Number(form.weight) : total;
  const locked = Boolean(saved);
  const confirmed = saved?.status === 'confirmed';

  const clear = () => { setWeighedAt({}); setForm(EMPTY); setItems([]); setSaved(null); setMsg(null); };

  const getWeight = async () => {
    setMsg(null);
    try {
      const r = await wmsService.reading(BRIDGE);
      setWeighedAt((t) => ({ ...t, Load: new Date().toISOString() }));
      setForm((f) => ({ ...f, weight: r.weight }));
      if (r.simulated) fail('No weighbridge is connected: this is a TEST weight, not a real reading.');
    } catch (e) {
      fail(e.response?.data?.message || 'Could not read the weighbridge.');
    }
  };

  const addItem = async () => {
    setMsg(null);
    const m = opts.netMaterials.find((x) => String(x.id) === String(form.materialId));
    if (!m) return fail('Select a material.');
    if (!form.weight) return fail('Get the weight before adding a material.');
    // The rate is the one already set for this material in WMS Trans > Masters >
    // Material Rate Update; it is shown, not typed, and adjusted on the Edit popup.
    let rate = 0;
    try {
      const r = await wmsService.materialRate(m.id, 'Purchase', form.partnerId || 0);
      rate = Number(r?.rate) || 0;
    } catch { /* no rate set for this material yet: it starts at 0 and can be adjusted */ }
    setItems((list) => [...list, {
      materialId: m.id, materialType: m.materialType, materialName: m.name, weighbridge: BRIDGE,
      materialWeight: form.weight, rate, rateAdjust: 0, moisture: 0,
    }]);
    setForm((f) => ({ ...f, materialId: '', weight: 0 }));
  };

  const editItem = (i, key, value) => setItems((list) => list.map((it, idx) => (idx === i ? { ...it, [key]: value } : it)));

  const finish = async () => {
    setMsg(null);
    if (!form.vehicleNumber.trim()) return fail('Enter the vehicle number.');
    if (godown ? !form.partyId : !form.partnerId) return fail('Select the vendor.');
    if (items.length === 0) return fail('Add at least one material.');
    setBusy(true);
    try {
      const w = await wmsService.create({
        entryKind: 'net', vehicleNumber: form.vehicleNumber, locationType: form.locationType, ...(godown ? { partyId: Number(form.partyId) } : { partnerId: Number(form.partnerId) }),
        weighbridge: BRIDGE, remarks: form.remarks, ewayBillNo: form.ewayBillNo, weighedAt: Object.values(weighedAt),
        items: items.map((it) => ({ ...it, rate: Number(it.rate) || 0, rateAdjust: Number(it.rateAdjust) || 0, moisture: Number(it.moisture) || 0 })),
      });
      setSaved(w);
      setItems(w.items);
      setMsg({ type: 'ok', text: `Saved. Bill number ${w.billNo}. Press Confirm to confirm the bill.` });
      loadHistory();
    } catch (e) {
      fail(e.response?.data?.message || 'Could not save the weighment.');
    } finally {
      setBusy(false);
    }
  };

  const confirmBill = async () => {
    if (!saved) return fail('Finish the weighment first.');
    try {
      const w = await wmsService.confirm(saved.id);
      setSaved(w);
      setMsg({ type: 'ok', text: `Bill ${w.billNo} confirmed.` });
      loadHistory();
    } catch (e) {
      fail(e.response?.data?.message || 'Could not confirm the bill.');
    }
  };

  // Moisture / Rust is a weight deducted from the material, not a percentage:
  // it is entered as Type + Weight on the Add Moisture/Rust popup.
  const amount = (it) => Math.round(it.finalRate * Math.max(0, Number(it.materialWeight || 0) - Number(it.moisture || 0)) * 100) / 100;
  const print = (mode) => () => {
    if (!saved) return fail('Finish the weighment first.');
    setPrinting(mode);
    document.body.classList.add('wms-printing');
    setTimeout(() => {
      window.print();
      document.body.classList.remove('wms-printing');
      setPrinting('');
    }, 50);
  };

  const openRow = async (row) => {
    try {
      const w = await wmsService.get(row.id);
      setSaved(w);
      setItems(w.items);
      setForm({ ...EMPTY, vehicleNumber: w.vehicleNumber, locationType: w.locationType, partyId: w.partyId || '', partnerId: w.partnerId || '', partyName: w.partyName || '', ewayBillNo: w.ewayBillNo || '', remarks: w.remarks || '' });
      setMsg(null);
    } catch {
      fail('Could not open that entry.');
    }
  };

  const removeRow = async (row, e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete bill ${row.billNo}?`)) return;
    try {
      await wmsService.remove(row.id);
      if (saved?.id === row.id) clear();
      setMsg({ type: 'ok', text: `Bill ${row.billNo} deleted.` });
      loadHistory();
    } catch (err) {
      fail(err.response?.data?.message || 'Could not delete the entry.');
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Purchase (Net Entry)&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      <div className="wbc__grid">
        {/* ---------- Entry ---------- */}
        <fieldset className="wbc__panel">
          <legend>Entry</legend>
          <fieldset className="wbc__inner" disabled={locked}>
          <div className="wbc__row">
            <label htmlFor="ne-veh">Vehicle Number</label>
            <div className="wbc__vehicle">
              <input id="ne-veh" value={form.vehicleNumber} onChange={set('vehicleNumber')} maxLength={20} />
              <button type="button" aria-label="Edit vehicle number" onClick={() => document.getElementById('ne-veh')?.focus()}><Pencil size={16} /></button>
            </div>
          </div>
          <div className="wbc__row"><label>Transaction Type</label><input aria-label="Transaction Type" value="Purchase" readOnly /></div>
          <div className="wbc__row">
            <label htmlFor="ne-type">Type</label>
            <select id="ne-type" value={form.locationType} onChange={(e) => setForm((f) => ({ ...f, locationType: e.target.value, partyId: '', partnerId: '', partyName: '' }))}>
              <option>Godown</option>
              <option>Van</option>
              <option>Outside</option>
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="ne-party">Vendor Name</label>
            {godown ? (
              <select id="ne-party" value={form.partyId} onChange={set('partyId')}>
                <option value="" />
                {parties.map((p) => <option key={p.id} value={p.id}>{p.code ? `${p.code} ` : ''}{p.name}</option>)}
              </select>
            ) : (
              <PartnerPicker id="ne-party" kind="vendor" disabled={locked} text={form.partyName}
                onText={(t) => setForm((f) => ({ ...f, partyName: t, partnerId: '' }))}
                onPick={(p) => setForm((f) => ({ ...f, partnerId: p.id, partyName: p.name }))} />
            )}
          </div>
          <div className="wbc__row">
            <label htmlFor="ne-tx">Type</label>
            <select id="ne-tx" disabled><option>Transaction</option></select>
          </div>
          <div className="wbc__row">
            <label htmlFor="ne-br">Weighment</label>
            <select id="ne-br" value={BRIDGE} disabled><option>{BRIDGE}</option></select>
          </div>
          <div className="wbc__row">
            <label htmlFor="ne-mat">Material</label>
            <select id="ne-mat" value={form.materialId} onChange={set('materialId')}>
              <option value="" />
              {opts.netMaterials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          {/* the weighbridge fills this, but it can also be typed when there is no bridge to read */}
          <div className="wbc__row"><label htmlFor="ne-wt">Weight</label>
            <input id="ne-wt" className="wbc__big wbc__big--edit" type="number" min="0" step="1" inputMode="numeric"
              value={form.weight || ''} disabled={locked} placeholder="0"
              onChange={(e) => setForm((f) => ({ ...f, weight: e.target.value === '' ? 0 : Number(e.target.value) }))} />
          </div>
          </fieldset>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--green" data-key="F1" disabled={locked} onClick={getWeight}>Get Weight</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F2" disabled={locked} onClick={addItem}>Add</button>
          </div>
        </fieldset>

        {/* ---------- Bill ---------- */}
        <div className="wbc__panel wbc__bill">
          <div className="wbc__billgrid">
            <div className="wbc__billfields">
              <div className="wbc__row"><label>Bill Number</label><input aria-label="Bill Number" value={saved?.billNo || ''} readOnly /></div>
              <div className="wbc__row"><label>Type</label><input aria-label="Type" value="IN" readOnly /></div>
              <div className="wbc__row"><label>No Of Material</label><input aria-label="No Of Material" value={items.length} readOnly /></div>
              <div className="wbc__row">
                <label htmlFor="ne-eway">E way bill no</label>
                <input id="ne-eway" value={form.ewayBillNo} onChange={set('ewayBillNo')} maxLength={30} disabled={saved?.status === 'confirmed'} />
              </div>
              <DispatchButton bill={saved} ewayBillNo={form.ewayBillNo} onError={fail} onSaved={(w) => { setSaved(w); setMsg({ type: 'ok', text: `Eway bill and dispatch saved for ${w.billNo}.` }); }} />
              <div className="wbc__row"><label>Material Weight</label><output className="wbc__big">{fmt(saved ? saved.materialWeight : shownWeight)}</output></div>
            </div>
            <div className="wbc__cams" aria-label="Vehicle cameras">
              {[1, 2, 3, 4].map((n) => <div key={n} className="wbc__cam" />)}
            </div>
          </div>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F7" onClick={print('weighment')}>Weighment Print</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F8" onClick={print('invoice')}>Invoice Print</button>
            {canCorrect && <button type="button" className="wbc__btn wbc__btn--darkgreen" data-key="Ctrl+G" disabled={!saved || confirmed} onClick={confirmBill}>Confirm</button>}
            <button type="button" className="wbc__btn wbc__btn--red" data-key="F9" disabled={locked || busy} onClick={finish}>{busy ? 'Saving…' : 'Finish'}</button>
          </div>
        </div>

        {/* ---------- Searching Entry ---------- */}
        <div className="wbc__panel wbc__search">
          <div className="wbc__legend">Searching Entry</div>
          <div className="wbc__searchbar">
            <input aria-label="Search entries" value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="button" data-key="F5" className="wbc__btn wbc__btn--blue wbc__btn--sm" onClick={loadHistory}>Refresh</button>
          </div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>Bill No</th><th>InvoiceDate</th><th>Vendor Name</th><th>Vehicle Number</th>{canCorrect && <th>Delete</th>}</tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className={saved?.id === h.id ? 'is-active' : ''} onClick={() => openRow(h)}>
                    <td>{h.billNo}</td><td>{fmtDate(h.createdAt)}</td><td>{h.partyName}</td><td>{h.vehicleNumber}</td>
                    {canCorrect && <td><button type="button" className="wbc__icon" aria-label="Delete bill" disabled={h.status === 'confirmed'} onClick={(e) => removeRow(h, e)}><Trash2 size={13} aria-hidden="true" /></button></td>}
                  </tr>
                ))}
                {history.length === 0 && <tr><td colSpan={5} className="wbc__empty">{q ? 'No matching bill.' : 'No entries yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="wbc__remarks">
            <label htmlFor="ne-rem">Remarks</label>
            <textarea id="ne-rem" value={form.remarks} onChange={set('remarks')} maxLength={500} disabled={locked} />
          </div>
        </div>
      </div>

      {/* ---------- Details ---------- */}
      <div className="wbc__details">
        <div className="wbc__legend">Details</div>
        <div className="wbc__tablewrap">
          <table className="wbc__table">
            <thead>
              <tr><th>Sno</th><th>Material Type</th><th>Material Name</th><th>Weighment Name</th><th>Material Weight</th><th>Rate (₹)</th><th>Rate Adjust (₹)</th><th>Edit</th><th>Final Rate (₹)</th><th>Moisture / Rust</th><th>Add</th><th>Sub Items</th><th>Print</th><th>Delete</th></tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id || i}>
                  <td>{i + 1}</td><td>{it.materialType}</td><td>{it.materialName}</td><td>{it.weighbridge}</td><td>{fmt(it.materialWeight)}</td>
                  <td className="wbc__num">{fmt(it.rate)}</td>
                  <td className="wbc__num">{fmt(it.rateAdjust)}</td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Edit rate" title="Edit rate" onClick={() => setRateRow(i)}><Pencil size={12} aria-hidden="true" /></button>}</td>
                  <td className="wbc__num">{fmt(locked ? it.finalRate : (Number(it.rateAdjust) || 0) || (Number(it.rate) || 0))}</td>
                  <td className="wbc__num">{fmt(it.moisture)}</td>
                  <td>{!locked && <button type="button" className="wbc__icon wbc__icon--add" aria-label="Add moisture or rust" title="Add Moisture/Rust" onClick={() => setMoistRow(i)}><Plus size={14} aria-hidden="true" /></button>}</td>
                  <td /><td><button type="button" className="wbc__link wbc__link--blue" disabled={!saved} onClick={print('weighment')}>Print</button></td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Delete row" onClick={() => setItems((l) => l.filter((_, idx) => idx !== i))}><Trash2 size={13} aria-hidden="true" /></button>}</td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={14} className="wbc__empty">No materials added.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {rateRow >= 0 && items[rateRow] && (
        <RateAdjustDialog
          row={items[rateRow]}
          onCancel={() => setRateRow(-1)}
          onSave={(rateAdjust) => {
            setItems((l) => l.map((x, idx) => (idx === rateRow ? { ...x, rateAdjust } : x)));
            setRateRow(-1);
          }} />
      )}

      {moistRow >= 0 && items[moistRow] && (
        <MoistureDialog
          row={items[moistRow]}
          onCancel={() => setMoistRow(-1)}
          onSave={(moistureLines, moisture) => {
            setItems((l) => l.map((x, idx) => (idx === moistRow ? { ...x, moistureLines, moisture } : x)));
            setMoistRow(-1);
          }} />
      )}

      {printing === 'weighment' && saved && <WeighmentSlip bill={saved} />}

      {printing === 'invoice' && saved && (
        <div className="wms-print">
          <h2>{printing === 'invoice' ? 'Invoice' : 'Weighment Slip'} - Purchase (Net Entry)</h2>
          <p className="wms-print__sub">Weight Bridge Management &middot; Bhosari, Pune</p>
          <table className="wms-print__meta"><tbody>
            <tr><th>Bill No</th><td>{saved.billNo}</td><th>Date</th><td>{fmtDateTime(saved.createdAt)}</td></tr>
            <tr><th>Vehicle</th><td>{saved.vehicleNumber}</td><th>Type</th><td>Purchase (IN) - {saved.locationType}</td></tr>
            <tr><th>Vendor</th><td>{saved.partyName}</td><th>E way bill</th><td>{saved.ewayBillNo || '-'}</td></tr>
          </tbody></table>
          <table className="wms-print__items">
            <thead><tr><th>#</th><th>Material</th><th>Net (kg)</th><th>Bales</th><th>Moisture</th>{printing === 'invoice' && <><th>Rate</th><th>Amount</th></>}</tr></thead>
            <tbody>
              {saved.items.map((it, i) => (
                <tr key={it.id}><td>{i + 1}</td><td>{it.materialName}</td><td>{fmt(it.materialWeight)}</td><td>{it.bales ?? ''}</td><td>{fmt(it.moisture)}</td>{printing === 'invoice' && <><td>{fmt(it.finalRate)}</td><td>{fmt(amount(it))}</td></>}</tr>
              ))}
            </tbody>
          </table>
          <p>Total net weight: <strong>{fmt(saved.materialWeight)} kg</strong></p>
          {printing === 'invoice' && <p>Total amount: <strong>₹ {fmt(saved.items.reduce((s, it) => s + amount(it), 0))}</strong></p>}
          {saved.remarks && <p>Remarks: {saved.remarks}</p>}
        </div>
      )}
    </div>
  );
}
