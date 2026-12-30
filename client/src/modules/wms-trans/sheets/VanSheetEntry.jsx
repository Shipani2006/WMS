import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import SheetTable from './SheetTable';
import { fmt, fmtDate, monthStart, num, printSlip, today } from './format';
import { acceptedQty, kmExpenses } from './vanMath';
import '../../wms/wms.css';

const EXPENSES = [
  ['diesel', 'Diesel Expenses'], ['driverSalary', 'Driver Salary'], ['loadmanWages', 'Loadman wages'], ['loadmanBata', 'Load Man Bata'],
  ['driverBata', 'Driver Bata'], ['food', 'Food'], ['weighment', 'Weighment Expenses'], ['otherExpenses', 'Police Fine/ toll and Other Expenses'],
  ['incentives', 'Van Purchase Incentives'], ['maintenance', 'Van Maintenance'],
];
const BLANK_ROW = { itemId: '', godownRate: '', vanRate: '', partyQty: '', godownQty: '', acceptedQty: '', interchange: false };
const r2 = (v) => Math.round(v * 100) / 100;

/** Same maths as the server and the old system. */
function compute(sheet, items) {
  const lines = items.map((it) => {
    const costVan = r2(num(it.vanRate) * num(it.acceptedQty));
    const costGodown = r2(num(it.godownRate) * num(it.acceptedQty));
    return { ...it, costVan, costGodown, profit: r2(costGodown - costVan) };
  });
  const sum = (k) => r2(lines.reduce((s, l) => s + num(l[k]), 0));
  const totalValue = sum('costVan');
  const gpRate = sum('costGodown');
  // Van Purchase Incentives is not a cost: it is added to the profit, as the old system does.
  const expenses = r2(EXPENSES.filter(([k]) => k !== 'incentives').reduce((s, [k]) => s + num(sheet[k]), 0));
  const purchaseRate = r2(totalValue + expenses);
  const finalTotal = r2(totalValue - num(sheet.deduction));
  return {
    lines, partyQty: sum('partyQty'), godownQty: sum('godownQty'), acceptedQty: sum('acceptedQty'), totalValue, gpRate, purchaseRate,
    profit: r2(gpRate - purchaseRate + num(sheet.incentives)), finalTotal, finalPaid: r2(finalTotal + num(sheet.gstAmount)), km: r2(Math.max(0, num(sheet.odometerEnd) - num(sheet.odometerStart))),
  };
}

function Field({ label, id, children }) {
  return <div className="wsx__field"><label htmlFor={id}>{label}</label>{children}</div>;
}

export default function VanSheetEntry() {
  const [opts, setOpts] = useState({ locations: [], items: [] });
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [loc, setLoc] = useState('0');
  const [rows, setRows] = useState([]);
  const [sheet, setSheet] = useState(null); // the sheet being edited
  const [items, setItems] = useState([]);
  const [dlg, setDlg] = useState(null); // { index|null, row }
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);

  const fail = (e, text) => setMsg({ type: 'error', text: getErrorMessage(e, text) });
  const search = useCallback(
    () => wmsService.vanSheets({ from, to, locationId: loc }).then(setRows).catch((e) => fail(e, 'Could not load the van sheets.')),
    [from, to, loc]
  );
  useEffect(() => { wmsService.vanOptions().then(setOpts).catch(() => {}); search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const c = useMemo(() => (sheet ? compute(sheet, items) : null), [sheet, items]);
  const locked = sheet?.status === 'submitted';
  const set = (k) => (e) => setSheet((s) => {
    const next = { ...s, [k]: e.target.value };
    if (k === 'odometerStart' || k === 'odometerEnd') {
      const km = num(next.odometerEnd) - num(next.odometerStart);
      if (num(next.odometerEnd) > 0 && km > 0) Object.assign(next, kmExpenses(km)); // diesel = km x 15, maintenance = km x 4 (still editable)
    }
    return next;
  });

  const open = async (r) => {
    try {
      const s = await wmsService.vanSheet(r.id);
      setSheet(s);
      setItems(s.items.map((i) => ({ ...i, interchange: false })));
      setMsg(null);
    } catch (e) { fail(e, 'Could not open the van sheet.'); }
  };

  const payload = (submit) => ({ ...sheet, submit, items: items.map((i) => ({ itemId: i.itemId, godownRate: i.godownRate, vanRate: i.vanRate, partyQty: i.partyQty, godownQty: i.godownQty, acceptedQty: i.acceptedQty })) });
  const save = async (submit) => {
    setMsg(null);
    setBusy(true);
    try {
      const s = await wmsService.saveVanSheet(sheet.id, payload(submit));
      setMsg({ type: 'ok', text: submit ? `Van sheet ${s.poNo} submitted.` : `Van sheet ${s.poNo} saved.` });
      if (submit) { setSheet(null); search(); } else { setSheet(s); setItems(s.items.map((i) => ({ ...i, interchange: false }))); search(); }
    } catch (e) { fail(e, 'Could not save the van sheet.'); } finally { setBusy(false); }
  };

  const revoke = async (r) => {
    if (!window.confirm(`Revoke van sheet ${r.poNo}? Its materials and expenses are deleted and the purchase order is opened again.`)) return;
    try { await wmsService.revokeVanSheet(r.id); setMsg({ type: 'ok', text: `${r.poNo} revoked.` }); search(); } catch (e) { fail(e, 'Could not revoke.'); }
  };

  const printFor = async (r, kind) => {
    try { const s = await wmsService.vanSheet(r.id); printSlip(setSlip, { ...s, kind }); } catch (e) { fail(e, 'Could not print.'); }
  };

  /* ---- material row dialog ---- */
  const dset = (k) => (e) => setDlg((d) => {
    const row = { ...d.row, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value };
    // accepted = the lower of party and godown quantity, unless "Quantity Interchange" is ticked
    if ((k === 'godownQty' || k === 'partyQty') && !row.interchange) row.acceptedQty = acceptedQty(row.partyQty, row.godownQty);
    if (k === 'interchange' && !row.interchange) row.acceptedQty = acceptedQty(row.partyQty, row.godownQty);
    return { ...d, row };
  });
  const addRow = () => {
    const r = dlg.row;
    if (!r.itemId) return setDlg((d) => ({ ...d, error: 'Select the material.' }));
    if (!(num(r.vanRate) >= 0) || r.vanRate === '' || r.godownRate === '') return setDlg((d) => ({ ...d, error: 'Enter the van rate and the godown rate.' }));
    if (num(r.acceptedQty) <= 0) return setDlg((d) => ({ ...d, error: 'Accepted quantity must be more than 0.' }));
    const name = opts.items.find((i) => String(i.id) === String(r.itemId))?.name || '';
    const row = { ...r, itemId: Number(r.itemId), itemName: name };
    setItems((list) => (dlg.index == null ? [...list, row] : list.map((x, i) => (i === dlg.index ? row : x))));
    setDlg(null);
    setMsg(null);
  };

  const listColumns = [
    { key: 'sheetDate', label: 'Date', render: (r) => fmtDate(r.sheetDate) },
    { key: 'poNo', label: 'Van Purchase No' },
    { key: 'godownName', label: 'Branch' },
    { key: 'vendorName', label: 'Name of Party' },
    { key: 'kgs', label: 'Number of Kgs', align: 'right', render: (r) => fmt(r.kgs) },
    { key: 'vanPurchaseValue', label: 'Van Purchase Value', align: 'right', render: (r) => fmt(r.vanPurchaseValue) },
    { key: 'godownCost', label: 'Cost Of Godown Purchase', align: 'right', render: (r) => fmt(r.godownCost) },
    { key: 'profit', label: 'Profit and Loss (Net)', align: 'right', render: (r) => fmt(r.profit) },
    { key: 'status', label: 'Status', render: (r) => (r.status === 'submitted' ? 'Submitted' : 'Draft') },
    { key: 'edit', label: 'Edit', render: (r) => <button type="button" className="wbc__link wbc__link--blue" onClick={() => open(r)}>{r.status === 'submitted' ? 'View' : 'Edit!'}</button> },
    { key: 'dp', label: 'Details Print', render: (r) => <button type="button" className="wbc__link wbc__link--blue" onClick={() => printFor(r, 'details')}>Print</button> },
    { key: 'ip', label: 'Invoice Print', render: (r) => <button type="button" className="wbc__link wbc__link--blue" onClick={() => printFor(r, 'invoice')}>Print</button> },
    { key: 'act', label: 'Action', render: (r) => <button type="button" className="wbc__link" onClick={() => revoke(r)}>Revoke</button> },
  ];

  return (
    <div className="wbc">
      <PageHeader title="Van Sheet Entry" subtitle="What the van brought back: quantity, expenses and the trip profit" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      {!sheet && (
        <>
          <div className="wbc__panel wsx__filters">
            <Field label="From Date" id="vs-from"><input id="vs-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To Date" id="vs-to"><input id="vs-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            <Field label="Location" id="vs-loc">
              <select id="vs-loc" value={loc} onChange={(e) => setLoc(e.target.value)}>
                <option value="0">All</option>
                {opts.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <div className="wbc__btns"><button type="button" className="wbc__btn wbc__btn--navy" onClick={search}>Search</button></div>
          </div>
          <div className="wbc__panel"><SheetTable columns={listColumns} rows={rows} empty="No van sheets. Use Van Purchase Order > Proceed Billing to create one." /></div>
        </>
      )}

      {sheet && (
        <div className="wbc__panel">
          <div className="wbc__legend">Van Sheet {sheet.poNo} {locked && '(submitted: Revoke it from the list to change it)'}</div>
          <fieldset className="wsx__fieldset" disabled={locked}>
            <div className="wsx__grid">
              <Field label="Van Purchase No" id="s-po"><input id="s-po" value={sheet.poNo} readOnly /></Field>
              <Field label="Date" id="s-date"><input id="s-date" type="date" value={sheet.sheetDate} onChange={set('sheetDate')} /></Field>
              <Field label="Name of Godown" id="s-gd"><input id="s-gd" value={sheet.godownName} readOnly /></Field>
              <Field label="Vehicle Number" id="s-veh"><input id="s-veh" value={sheet.vehicleNumber} readOnly /></Field>
              <Field label="Driver Name" id="s-drv"><input id="s-drv" value={sheet.driverName || ''} readOnly /></Field>
              <Field label="Odometer Start Reading" id="s-os"><input id="s-os" type="number" min="0" step="0.01" value={sheet.odometerStart} onChange={set('odometerStart')} /></Field>
              <Field label="Odometer End Reading" id="s-oe"><input id="s-oe" type="number" min="0" step="0.01" value={sheet.odometerEnd} onChange={set('odometerEnd')} /></Field>
              <Field label="Number of Kilometer" id="s-km"><input id="s-km" value={fmt(c.km)} readOnly /></Field>
              <Field label="No of Load Man" id="s-lm"><input id="s-lm" type="number" min="0" value={sheet.loadmanCount} onChange={set('loadmanCount')} /></Field>
              <Field label="Name of Telecaller" id="s-tc"><input id="s-tc" value={sheet.telecallerName || ''} onChange={set('telecallerName')} maxLength={80} /></Field>
              <Field label="GST Type" id="s-gt">
                <select id="s-gt" value={sheet.gstType} onChange={set('gstType')}><option>Without GST</option><option>GST</option></select>
              </Field>
              <Field label="Estimated Quantity Order" id="s-eq"><input id="s-eq" type="number" min="0" value={sheet.estimatedQtyOrder} onChange={set('estimatedQtyOrder')} /></Field>
              <Field label="Vendor Name" id="s-vn"><input id="s-vn" value={sheet.vendorName} readOnly /></Field>
              <Field label="Name of Supervisor for Grading" id="s-sg"><input id="s-sg" value={sheet.gradingSupervisor || ''} onChange={set('gradingSupervisor')} maxLength={80} /></Field>
              <Field label="GST No" id="s-gn"><input id="s-gn" value={sheet.gstNo || ''} onChange={set('gstNo')} maxLength={30} /></Field>
              <Field label="Vendor Location" id="s-vl"><input id="s-vl" value={sheet.vendorLocation || ''} onChange={set('vendorLocation')} maxLength={120} /></Field>
            </div>

            <div className="wsx__rowhead">
              <span className="wbc__legend">List of Purchased</span>
              <button type="button" className="wbc__btn wbc__btn--green wbc__btn--sm" onClick={() => setDlg({ index: null, row: { ...BLANK_ROW } })}>Add NewRow</button>
            </div>
            <div className="wbc__tablewrap wsx__wrap">
              <table className="wbc__table">
                <thead><tr><th>Material Name</th><th>Godown Rate</th><th>Van Rate</th><th>Party Quantity</th><th>Godown Quantity</th><th>Accepted Quantity</th><th>Cost of Van Purchase</th><th>Profit / (Loss)</th><th>Cost of Godown Purchase</th><th>Edit</th><th>Delete</th></tr></thead>
                <tbody>
                  {c.lines.map((l, i) => (
                    <tr key={l.id || i}>
                      <td>{l.itemName}</td><td>{fmt(l.godownRate)}</td><td>{fmt(l.vanRate)}</td><td>{fmt(l.partyQty)}</td><td>{fmt(l.godownQty)}</td><td>{fmt(l.acceptedQty)}</td>
                      <td>{fmt(l.costVan)}</td><td>{fmt(l.profit)}</td><td>{fmt(l.costGodown)}</td>
                      <td><button type="button" className="wbc__link wbc__link--blue" onClick={() => setDlg({ index: i, row: { ...l, interchange: num(l.acceptedQty) !== num(acceptedQty(l.partyQty, l.godownQty)) } })}>Edit!</button></td>
                      <td><button type="button" className="wbc__link" onClick={() => setItems((list) => list.filter((_, x) => x !== i))}>Delete!</button></td>
                    </tr>
                  ))}
                  {c.lines.length === 0 && <tr><td colSpan={11} className="wbc__empty">No materials added.</td></tr>}
                </tbody>
                {c.lines.length > 0 && (
                  <tfoot><tr><th>Total</th><th /><th /><th>{fmt(c.partyQty)}</th><th>{fmt(c.godownQty)}</th><th>{fmt(c.acceptedQty)}</th><th>{fmt(c.totalValue)}</th><th>{fmt(r2(c.gpRate - c.totalValue))}</th><th>{fmt(c.gpRate)}</th><th /><th /></tr></tfoot>
                )}
              </table>
            </div>

            <div className="wsx__grid wsx__grid--gap">
              {EXPENSES.map(([k, label]) => (
                <Field key={k} label={label} id={`s-${k}`}><input id={`s-${k}`} type="number" min="0" step="0.01" value={sheet[k]} onChange={set(k)} /></Field>
              ))}
              <Field label="Total purchase as per VP rate" id="s-vp"><input id="s-vp" value={fmt(c.purchaseRate)} readOnly /></Field>
              <Field label="Total purchase as per GP rate" id="s-gp"><input id="s-gp" value={fmt(c.gpRate)} readOnly /></Field>
              <Field label="Deduction" id="s-ded"><input id="s-ded" type="number" min="0" step="0.01" value={sheet.deduction} onChange={set('deduction')} /></Field>
              <Field label="Profit/Loss" id="s-pl"><input id="s-pl" value={fmt(c.profit)} readOnly /></Field>
              <Field label="Total Value" id="s-tv"><input id="s-tv" value={fmt(c.totalValue)} readOnly /></Field>
              <Field label="Final Total Value" id="s-ftv"><input id="s-ftv" value={fmt(c.finalTotal)} readOnly /></Field>
              <Field label="GST Amount" id="s-ga"><input id="s-ga" type="number" min="0" step="0.01" value={sheet.gstAmount} onChange={set('gstAmount')} /></Field>
              <Field label="Final amount to be paid" id="s-fp"><input id="s-fp" value={fmt(c.finalPaid)} readOnly /></Field>
            </div>
            <div className="wsx__grid">
              <Field label="Remarks" id="s-rm"><textarea id="s-rm" value={sheet.remarks || ''} onChange={set('remarks')} maxLength={500} rows={3} /></Field>
              <Field label="Vendor Account details" id="s-va"><textarea id="s-va" value={sheet.vendorAccount || ''} onChange={set('vendorAccount')} maxLength={500} rows={3} /></Field>
            </div>
          </fieldset>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" disabled={locked || busy} onClick={() => save(false)}>Save</button>
            <button type="button" className="wbc__btn wbc__btn--green" disabled={locked || busy} onClick={() => save(true)}>Submit</button>
            <button type="button" className="wbc__btn wbc__btn--navy" onClick={() => { if (!locked && !window.confirm('Changes that are not saved will be lost. Go back?')) return; setSheet(null); search(); }}>Back</button>
          </div>
        </div>
      )}

      {dlg && (
        <div className="wsx__overlay" role="dialog" aria-modal="true" aria-label="Add material">
          <div className="wsx__dialog">
            <div className="wbc__legend">Please Enter List of Stock Purchased</div>
            {dlg.error && <div className="wbc__msg wbc__msg--error" role="alert">{dlg.error}</div>}
            <div className="wsx__grid">
              <Field label="Material Name*" id="d-mat">
                <select id="d-mat" value={dlg.row.itemId} onChange={dset('itemId')}>
                  <option value="">--Select--</option>
                  {opts.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
              </Field>
              <Field label="Van Rate*" id="d-vr"><input id="d-vr" type="number" min="0" step="0.01" value={dlg.row.vanRate} onChange={dset('vanRate')} /></Field>
              <Field label="Godown Rate*" id="d-gr"><input id="d-gr" type="number" min="0" step="0.01" value={dlg.row.godownRate} onChange={dset('godownRate')} /></Field>
              <Field label="Party Quantity*" id="d-pq"><input id="d-pq" type="number" min="0" step="0.01" value={dlg.row.partyQty} onChange={dset('partyQty')} /></Field>
              <Field label="Godown Quantity*" id="d-gq"><input id="d-gq" type="number" min="0" step="0.01" value={dlg.row.godownQty} onChange={dset('godownQty')} /></Field>
              <Field label="Quantity Interchange" id="d-qi"><input id="d-qi" type="checkbox" checked={dlg.row.interchange} onChange={dset('interchange')} /></Field>
              <Field label="Accepted Quantity" id="d-aq"><input id="d-aq" type="number" min="0" step="0.01" value={dlg.row.acceptedQty} onChange={dset('acceptedQty')} readOnly={!dlg.row.interchange} /></Field>
              <Field label="Cost of Van Purchase*" id="d-cv"><input id="d-cv" value={fmt(num(dlg.row.vanRate) * num(dlg.row.acceptedQty))} readOnly /></Field>
              <Field label="Profit / (Loss)" id="d-pl"><input id="d-pl" value={fmt((num(dlg.row.godownRate) - num(dlg.row.vanRate)) * num(dlg.row.acceptedQty))} readOnly /></Field>
              <Field label="Cost of Godown Purchase" id="d-cg"><input id="d-cg" value={fmt(num(dlg.row.godownRate) * num(dlg.row.acceptedQty))} readOnly /></Field>
            </div>
            <div className="wbc__btns">
              <button type="button" className="wbc__btn wbc__btn--green" onClick={addRow}>{dlg.index == null ? 'Add New Item' : 'Update Item'}</button>
              <button type="button" className="wbc__btn wbc__btn--navy" onClick={() => setDlg(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {slip && (
        <div className="wms-print">
          <h2>{slip.kind === 'invoice' ? 'Van Purchase Invoice' : 'Van Sheet Details'}</h2>
          <p className="wms-print__sub">Claritas Recyclers &middot; {slip.godownName}</p>
          <table className="wms-print__meta"><tbody>
            <tr><th>Van Purchase No</th><td>{slip.poNo}</td><th>Date</th><td>{fmtDate(slip.sheetDate)}</td></tr>
            <tr><th>Vendor</th><td>{slip.vendorName}</td><th>Vehicle</th><td>{slip.vehicleNumber}</td></tr>
            <tr><th>Odometer</th><td>{fmt(slip.odometerStart)} to {fmt(slip.odometerEnd)} ({fmt(slip.totals.kilometer)} km)</td><th>GST</th><td>{slip.gstType} {slip.gstNo || ''}</td></tr>
          </tbody></table>
          <table className="wms-print__items">
            <thead><tr><th>#</th><th>Material</th>{slip.kind === 'details' && <><th>Godown Rate</th><th>Party Qty</th><th>Godown Qty</th></>}<th>Van Rate</th><th>Accepted Qty</th><th>Amount</th>{slip.kind === 'details' && <th>Profit / (Loss)</th>}</tr></thead>
            <tbody>
              {slip.items.map((l, i) => <tr key={l.id}><td>{i + 1}</td><td>{l.itemName}</td>{slip.kind === 'details' && <><td>{fmt(l.godownRate)}</td><td>{fmt(l.partyQty)}</td><td>{fmt(l.godownQty)}</td></>}<td>{fmt(l.vanRate)}</td><td>{fmt(l.acceptedQty)}</td><td>{fmt(l.costVan)}</td>{slip.kind === 'details' && <td>{fmt(l.profit)}</td>}</tr>)}
            </tbody>
          </table>
          {slip.kind === 'details' && <p>{EXPENSES.filter(([k]) => Number(slip[k]) > 0).map(([k, label]) => `${label}: ${fmt(slip[k])}`).join(' · ')}</p>}
          {slip.kind === 'details' && (
            <p>Expenses: {fmt(slip.totals.expenses)} &middot; Total as per VP rate: {fmt(slip.totals.purchaseRate)} &middot; Total as per GP rate: {fmt(slip.totals.gpRate)} &middot; Profit/Loss: <strong>{fmt(slip.totals.profit)}</strong></p>
          )}
          <p>Total value: {fmt(slip.totals.totalValue)} &middot; Deduction: {fmt(slip.deduction)} &middot; GST: {fmt(slip.gstAmount)} &middot; <strong>Final amount to be paid: {fmt(slip.totals.finalPaid)}</strong></p>
          {slip.vendorAccount && <p>Vendor account: {slip.vendorAccount}</p>}
          {slip.remarks && <p>Remarks: {slip.remarks}</p>}
        </div>
      )}
    </div>
  );
}
