import { useAuth } from '../../../context/AuthContext';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import SheetTable from './SheetTable';
import { fmt, fmtDate, monthStart, printSlip, today } from './format';
import '../../wms/wms.css';

const VENDOR_LIMIT = 100;
const BLANK = {
  locationId: '', vehicleNumber: '', driverName: '', telecallerName: '', loadmanCount: '', loadmanNames: '',
  vendorId: '', materialTypes: [], estimatedQty: '', vendorLocation: '', kilometerApprox: '',
};

function Field({ label, id, required, children }) {
  return <div className="wsx__field"><label htmlFor={id}>{label}{required && <span className="wsx__req">*</span>}</label>{children}</div>;
}

export default function VanPurchaseOrder() {
  const canCorrect = ['admin', 'head', 'supervisor'].includes(useAuth().user?.role);
  const [opts, setOpts] = useState({ locations: [], vendors: [], vans: [], items: [], materialTypes: [] });
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [loc, setLoc] = useState('0');
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null);
  const [editId, setEditId] = useState(null);
  const [typeVehicle, setTypeVehicle] = useState(false);
  const [vendorFilter, setVendorFilter] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);

  const fail = (e, text) => setMsg({ type: 'error', text: getErrorMessage(e, text) });
  const search = useCallback(
    () => wmsService.vanOrders({ from, to, locationId: loc }).then(setRows).catch((e) => fail(e, 'Could not load the orders.')),
    [from, to, loc]
  );
  useEffect(() => { wmsService.vanOptions().then(setOpts).catch((e) => fail(e, 'Could not load the lists.')); search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const vendors = useMemo(() => {
    const q = vendorFilter.trim().toLowerCase();
    const found = q ? opts.vendors.filter((v) => `${v.code || ''} ${v.name}`.toLowerCase().includes(q)) : opts.vendors;
    const shown = found.slice(0, VENDOR_LIMIT); // the master has thousands of vendors: show the first matches only
    const chosen = opts.vendors.find((v) => String(v.id) === String(form?.vendorId));
    return chosen && !shown.includes(chosen) ? [chosen, ...shown] : shown;
  }, [opts.vendors, vendorFilter, form?.vendorId]);

  const openNew = () => { setEditId(null); setForm({ ...BLANK, locationId: opts.locations[0]?.id || '' }); setTypeVehicle(false); setVendorFilter(''); setMsg(null); };
  const openEdit = (r) => {
    setEditId(r.id);
    setForm({
      locationId: r.locationId, vehicleNumber: r.vehicleNumber, driverName: r.driverName || '', telecallerName: r.telecallerName || '', loadmanCount: r.loadmanCount || '',
      loadmanNames: r.loadmanNames || '', vendorId: r.vendorId, materialTypes: r.materialTypes ? r.materialTypes.split(',') : [], estimatedQty: r.estimatedQty || '',
      vendorLocation: r.vendorLocation || '', kilometerApprox: r.kilometerApprox || '',
    });
    setTypeVehicle(!opts.vans.includes(r.vehicleNumber));
    setVendorFilter('');
    setMsg(null);
  };
  const toggleType = (t) => setForm((f) => ({ ...f, materialTypes: f.materialTypes.includes(t) ? f.materialTypes.filter((x) => x !== t) : [...f.materialTypes, t] }));

  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const payload = { ...form, locationId: Number(form.locationId), vendorId: Number(form.vendorId) };
      const saved = editId ? await wmsService.updateVanOrder(editId, payload) : await wmsService.addVanOrder(payload);
      setForm(null);
      setMsg({ type: 'ok', text: `Van purchase order ${saved.poNo} saved.` });
      search();
    } catch (err) {
      fail(err, 'Could not save the order.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r) => {
    if (!window.confirm(`Delete ${r.poNo}?`)) return;
    try { await wmsService.deleteVanOrder(r.id); setMsg({ type: 'ok', text: `${r.poNo} deleted.` }); search(); } catch (err) { fail(err, 'Could not delete.'); }
  };
  const billing = async (r) => {
    if (!window.confirm(`Send ${r.poNo} to billing? The order will be closed and a van sheet created.`)) return;
    try { await wmsService.vanBilling(r.id); setMsg({ type: 'ok', text: `${r.poNo} sent to billing. Open Van > Van Sheet Entry to fill it.` }); search(); } catch (err) { fail(err, 'Could not proceed to billing.'); }
  };

  // the server refuses these two for the entry-only (godown) role
  const columns = [
    { key: 'createdDate', label: 'Created Date', render: (r) => fmtDate(r.createdDate) },
    { key: 'poNo', label: 'Van Purchase Order No' },
    { key: 'godownName', label: 'Godown Name' },
    { key: 'vendorName', label: 'Vendor Name' },
    { key: 'status', label: 'Status', render: (r) => (r.status === 'open' ? 'Open' : 'Closed') },
    { key: 'edit', label: 'Edit', render: (r) => <button type="button" className="wbc__link wbc__link--blue" disabled={r.status !== 'open'} onClick={() => openEdit(r)}>Edit!</button> },
    { key: 'print', label: 'Print', render: (r) => <button type="button" className="wbc__link wbc__link--blue" onClick={() => printSlip(setSlip, r)}>Print</button> },
    ...(canCorrect ? [
    { key: 'billing', label: 'Proceed Billing', render: (r) => <button type="button" className="wbc__link wbc__link--blue" disabled={r.status !== 'open'} onClick={() => billing(r)}>Submit</button> },
    { key: 'action', label: 'Action', render: (r) => <button type="button" className="wbc__link" disabled={r.status !== 'open'} onClick={() => remove(r)}>Delete</button> },
    ] : []),
  ];

  return (
    <div className="wbc">
      <PageHeader title="Van Purchase Order" subtitle="Orders raised before a van leaves to collect material" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      {!form && (
        <>
          <div className="wbc__panel wsx__filters">
            <Field label="From Date" id="vo-from"><input id="vo-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To Date" id="vo-to"><input id="vo-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            <Field label="Location" id="vo-loc">
              <select id="vo-loc" value={loc} onChange={(e) => setLoc(e.target.value)}>
                <option value="0">All</option>
                {opts.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <div className="wbc__btns">
              <button type="button" className="wbc__btn wbc__btn--navy" onClick={search}>Search</button>
              <button type="button" className="wbc__btn wbc__btn--green" onClick={openNew}>Add New</button>
            </div>
          </div>
          <div className="wbc__panel"><SheetTable columns={columns} rows={rows} /></div>
        </>
      )}

      {form && (
        <form className="wbc__panel" onSubmit={save}>
          <div className="wbc__legend">{editId ? 'Edit Van Purchase Order' : 'New Van Purchase Order'}</div>
          <div className="wsx__grid">
            <Field label="Name of Godown" id="vf-loc" required>
              <select id="vf-loc" value={form.locationId} onChange={set('locationId')} required>
                {opts.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <Field label="Vehicle Number" id="vf-veh" required>
              <div className="wsx__inline">
                <input type="checkbox" checked={typeVehicle} onChange={(e) => { setTypeVehicle(e.target.checked); setForm((f) => ({ ...f, vehicleNumber: '' })); }} aria-label="Type the vehicle number" title="Tick to type a vehicle that is not in the list" />
                {typeVehicle
                  ? <input id="vf-veh" value={form.vehicleNumber} onChange={set('vehicleNumber')} maxLength={40} placeholder="Type vehicle number" required />
                  : <select id="vf-veh" value={form.vehicleNumber} onChange={set('vehicleNumber')} required><option value="">Select</option>{opts.vans.map((v) => <option key={v}>{v}</option>)}</select>}
              </div>
            </Field>
            <Field label="Driver Name" id="vf-drv"><input id="vf-drv" value={form.driverName} onChange={set('driverName')} maxLength={80} /></Field>
            <Field label="Name of Telecaller" id="vf-tel"><input id="vf-tel" value={form.telecallerName} onChange={set('telecallerName')} maxLength={80} /></Field>
            <Field label="No of Loadman" id="vf-lm"><input id="vf-lm" type="number" min="0" value={form.loadmanCount} onChange={set('loadmanCount')} /></Field>
            <Field label="Name of Loadmans" id="vf-lmn"><input id="vf-lmn" value={form.loadmanNames} onChange={set('loadmanNames')} maxLength={200} /></Field>
            <Field label="Vendor Name" id="vf-ven" required>
              <input value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} placeholder="Type to find a vendor (first 100 matches shown)" aria-label="Find vendor" />
              <select id="vf-ven" value={form.vendorId} onChange={set('vendorId')} required size={4}>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.code ? `${v.code} ` : ''}{v.name}</option>)}
              </select>
            </Field>
            <Field label="Material Type" id="vf-mt">
              <div className="wsx__checks" id="vf-mt">
                {opts.materialTypes.map((t) => (
                  <label key={t}><input type="checkbox" checked={form.materialTypes.includes(t)} onChange={() => toggleType(t)} /> {t}</label>
                ))}
              </div>
            </Field>
            <Field label="Estimated Quantity" id="vf-eq"><input id="vf-eq" type="number" min="0" step="0.01" value={form.estimatedQty} onChange={set('estimatedQty')} /></Field>
            <Field label="Vendor Location" id="vf-vl"><input id="vf-vl" value={form.vendorLocation} onChange={set('vendorLocation')} maxLength={120} /></Field>
            <Field label="Kilometer(approx.)" id="vf-km"><input id="vf-km" value={form.kilometerApprox} onChange={set('kilometerApprox')} maxLength={30} /></Field>
          </div>
          <div className="wbc__btns">
            <button type="submit" className="wbc__btn wbc__btn--green" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={() => setForm({ ...BLANK, locationId: opts.locations[0]?.id || '' })}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--navy" onClick={() => setForm(null)}>Back</button>
          </div>
        </form>
      )}

      {slip && (
        <div className="wms-print">
          <h2>Van Purchase Order</h2>
          <p className="wms-print__sub">Claritas Recyclers &middot; {slip.godownName}</p>
          <table className="wms-print__meta"><tbody>
            <tr><th>Order No</th><td>{slip.poNo}</td><th>Date</th><td>{fmtDate(slip.createdDate)}</td></tr>
            <tr><th>Vehicle</th><td>{slip.vehicleNumber}</td><th>Driver</th><td>{slip.driverName || '-'}</td></tr>
            <tr><th>Vendor</th><td>{slip.vendorName}</td><th>Vendor Location</th><td>{slip.vendorLocation || '-'}</td></tr>
            <tr><th>Telecaller</th><td>{slip.telecallerName || '-'}</td><th>Loadmen</th><td>{slip.loadmanCount} {slip.loadmanNames ? `(${slip.loadmanNames})` : ''}</td></tr>
            <tr><th>Material Type</th><td>{slip.materialTypes || '-'}</td><th>Estimated Qty</th><td>{fmt(slip.estimatedQty)}</td></tr>
            <tr><th>Kilometer</th><td>{slip.kilometerApprox || '-'}</td><th>Status</th><td>{slip.status === 'open' ? 'Open' : 'Closed'}</td></tr>
          </tbody></table>
        </div>
      )}
    </div>
  );
}
