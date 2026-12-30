import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import SheetTable from './SheetTable';
import { monthStart, today } from './format';
import '../../wms/wms.css';

const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '');
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const BLANK = {
  invNo: '', loadDate: '', lorryNo: '', transportName: '', millName: '', materialName: '', totalTonage: '', deduction: '0', perTon: '',
  loadCharge: '0', secondWeighment: '0', lorryBal: '0', balPayDate: '', lorryBalPaid: false,
  accountName: '', accountNumber: '', ifscCode: '', vehNo: '', vendorCode: '',
};

const blank = () => ({ ...BLANK, loadDate: today() }); // dated when the form is opened or cleared

/** Same arithmetic as the server and the old system, shown live while typing. */
function calc(f) {
  const raw = (num(f.totalTonage) - num(f.deduction)) * num(f.perTon);
  const totalAmount = raw > 0 ? Math.round(raw / 100) * 100 : 0;
  const roundOff = raw > 0 ? Math.round(totalAmount - raw) : 0;
  const lorryAdv = totalAmount - num(f.loadCharge);
  const advPayable = lorryAdv - num(f.lorryBal) - num(f.secondWeighment);
  return { totalAmount, roundOff, lorryAdv, advPayable, advBal: num(f.lorryBal) };
}

function Field({ label, id, children }) {
  return <div className="wsx__field"><label htmlFor={id}>{label}</label>{children}</div>;
}

export default function LoadSheetEntry() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null); // null = list, else the form values
  const [editId, setEditId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const fail = (e, text) => setMsg({ type: 'error', text: getErrorMessage(e, text) });
  const search = useCallback(() => wmsService.loadSheets({ from, to }).then(setRows).catch((e) => fail(e, 'Could not load the load sheets.')), [from, to]);
  useEffect(() => { search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const c = useMemo(() => (form ? calc(form) : null), [form]);

  const openNew = () => { setEditId(null); setForm(blank()); setMsg(null); };
  const openEdit = (r) => {
    setEditId(r.id);
    setForm({ ...BLANK, ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, r[k] ?? BLANK[k]])), lorryBalPaid: Boolean(r.lorryBalPaid), balPayDate: r.balPayDate || '' });
    setMsg(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const payload = { ...form };
      if (editId) await wmsService.updateLoadSheet(editId, payload); else await wmsService.addLoadSheet(payload);
      setForm(null);
      setMsg({ type: 'ok', text: editId ? 'Load sheet updated.' : 'Load sheet saved.' });
      search();
    } catch (err) {
      fail(err, 'Could not save the load sheet.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editId || !window.confirm(`Delete load sheet ${form.invNo}?`)) return;
    try {
      await wmsService.deleteLoadSheet(editId);
      setForm(null);
      setMsg({ type: 'ok', text: 'Load sheet deleted.' });
      search();
    } catch (err) {
      fail(err, 'Could not delete.');
    }
  };

  const columns = [
    { key: 'loadDate', label: 'LoadDate', render: (r) => fmtDate(r.loadDate) },
    { key: 'lorryNo', label: 'LorryNumber' },
    { key: 'invNo', label: 'InvNo' },
    { key: 'transportName', label: 'TransportName' },
    { key: 'materialName', label: 'MaterialName' },
    { key: 'totalTonage', label: 'TotalTonage', align: 'right', render: (r) => Number(r.totalTonage).toFixed(2) },
    { key: 'edit', label: 'Edit', render: (r) => <button type="button" className="wbc__link wbc__link--blue" onClick={() => openEdit(r)}>Edit</button> },
  ];

  return (
    <div className="wbc">
      <PageHeader title="Entry Load Sheet" subtitle="Load sheets: lorry, transport and tonnage of each despatch" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      {!form && (
        <>
          <div className="wbc__panel wsx__filters">
            <Field label="From date" id="ls-from"><input id="ls-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To Date" id="ls-to"><input id="ls-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            <div className="wbc__btns">
              <button type="button" className="wbc__btn wbc__btn--navy" onClick={search}>Search</button>
              <button type="button" className="wbc__btn wbc__btn--green" onClick={openNew}>Add New</button>
            </div>
          </div>
          <div className="wbc__panel"><SheetTable columns={columns} rows={rows} /></div>
        </>
      )}

      {form && (
        <form className="wbc__panel" onSubmit={submit}>
          <div className="wbc__legend">{editId ? 'Edit Load Sheet' : 'New Load Sheet'}</div>
          <div className="wsx__grid">
            <Field label="Inv No" id="f-inv"><input id="f-inv" value={form.invNo} onChange={set('invNo')} maxLength={40} required /></Field>
            <Field label="Load Date" id="f-date"><input id="f-date" type="date" value={form.loadDate} onChange={set('loadDate')} required /></Field>
            <Field label="Lorry No" id="f-lorry"><input id="f-lorry" value={form.lorryNo} onChange={set('lorryNo')} maxLength={30} required /></Field>
            <Field label="Transport Names" id="f-trans"><input id="f-trans" value={form.transportName} onChange={set('transportName')} maxLength={120} required /></Field>
            <Field label="Mill Name" id="f-mill"><input id="f-mill" value={form.millName} onChange={set('millName')} maxLength={120} /></Field>
            <Field label="Material Name" id="f-mat"><input id="f-mat" value={form.materialName} onChange={set('materialName')} maxLength={120} required /></Field>
            <Field label="Total Tonage" id="f-ton"><input id="f-ton" type="number" step="0.01" min="0" value={form.totalTonage} onChange={set('totalTonage')} required /></Field>
            <Field label="Deduction" id="f-ded"><input id="f-ded" type="number" step="0.01" min="0" value={form.deduction} onChange={set('deduction')} /></Field>
            <Field label="Per Ton" id="f-pt"><input id="f-pt" type="number" min="0" step="0.01" value={form.perTon} onChange={set('perTon')} required /></Field>
            <Field label="Round Off Amt" id="f-ro"><input id="f-ro" value={c.roundOff} readOnly /></Field>
            <Field label="Total Amount" id="f-ta"><input id="f-ta" value={fmt(c.totalAmount)} readOnly /></Field>
            <Field label="Load Charge" id="f-lc"><input id="f-lc" type="number" min="0" step="0.01" value={form.loadCharge} onChange={set('loadCharge')} /></Field>
            <Field label="Lorry Adv" id="f-la"><input id="f-la" value={fmt(c.lorryAdv)} readOnly /></Field>
            <Field label="Second Weighment Charges" id="f-sw"><input id="f-sw" type="number" min="0" step="0.01" value={form.secondWeighment} onChange={set('secondWeighment')} /></Field>
            <Field label="Adv/Bal Paybl" id="f-ap"><input id="f-ap" value={fmt(c.advPayable)} readOnly /></Field>
            <Field label="Lorry Bal" id="f-lb"><input id="f-lb" type="number" min="0" step="0.01" value={form.lorryBal} onChange={set('lorryBal')} /></Field>
            <Field label="Bal Pay Date" id="f-bd"><input id="f-bd" type="date" value={form.balPayDate} onChange={set('balPayDate')} /></Field>
            <Field label="Adv Bal" id="f-ab"><input id="f-ab" value={fmt(c.advBal)} readOnly /></Field>
            <Field label="Account Name" id="f-an"><input id="f-an" value={form.accountName} onChange={set('accountName')} maxLength={120} /></Field>
            <Field label="Account Number" id="f-ac"><input id="f-ac" value={form.accountNumber} onChange={set('accountNumber')} maxLength={40} /></Field>
            <Field label="IFSC Code" id="f-if"><input id="f-if" value={form.ifscCode} onChange={set('ifscCode')} maxLength={20} /></Field>
            <Field label="Veh No" id="f-vn"><input id="f-vn" type="number" min="0" value={form.vehNo} onChange={set('vehNo')} /></Field>
            <Field label="Transport Vendor Code" id="f-vc"><input id="f-vc" value={form.vendorCode} onChange={set('vendorCode')} maxLength={30} /></Field>
            <Field label="Lorry balance paid" id="f-pd"><input id="f-pd" type="checkbox" checked={form.lorryBalPaid} onChange={set('lorryBalPaid')} /></Field>
          </div>
          <div className="wbc__btns">
            <button type="submit" className="wbc__btn wbc__btn--green" disabled={busy}>{busy ? 'Saving…' : 'Submit'}</button>
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={() => setForm(null)}>Back</button>
            {editId && <button type="button" className="wbc__btn wbc__btn--red" onClick={remove}>Delete</button>}
          </div>
        </form>
      )}
    </div>
  );
}
