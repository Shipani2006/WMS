import { useState } from 'react';
import { wmsService } from '../../wms/wmsService';
import { fmt, fmtDate, num, printSlip } from './format';
import '../../wms/wms.css';

const COMPANY = 'Claritas Recyclers Private Limited';
const amount = (it) => Math.round(num(it.materialWeight) * num(it.finalRate) * 100) / 100;
const dt = (d) => (d ? new Date(d).toLocaleString('en-GB') : '');

/** The document that is printed for each screen. `bill` is a weighment with its items. */
function Document({ kind, bill, pages }) {
  const head = (title) => (
    <>
      <h2>{title}</h2>
      <p className="wms-print__sub">{COMPANY} &middot; Weight Bridge Management</p>
      <table className="wms-print__meta"><tbody>
        <tr><th>{bill.transactionType === 'Sales' ? 'Invoice No' : 'Bill No'}</th><td>{bill.billNo}</td><th>Date</th><td>{dt(bill.createdAt)}</td></tr>
        <tr><th>Vehicle</th><td>{bill.vehicleNumber}</td><th>{bill.transactionType === 'Sales' ? 'Customer' : 'Vendor'}</th><td>{bill.partyName}</td></tr>
        <tr><th>Type</th><td>{bill.transactionType} ({bill.direction}) - {bill.locationType}</td><th>E way bill</th><td>{bill.ewayBillNo || '-'}</td></tr>
      </tbody></table>
    </>
  );

  if (kind === 'weighment') {
    return (
      <div className="wms-print">
        {head('Weighment Slip')}
        <table className="wms-print__items">
          <thead><tr><th>#</th><th>Material</th><th>Weighbridge</th><th>Gross</th><th>Net weight (kg)</th><th>Moisture</th></tr></thead>
          <tbody>{bill.items.map((it, i) => <tr key={it.id}><td>{i + 1}</td><td>{it.materialName}</td><td>{it.weighbridge}</td><td>{fmt(it.grossWeight)}</td><td>{fmt(it.materialWeight)}</td><td>{fmt(it.moisture)}</td></tr>)}</tbody>
        </table>
        <p>Gross {fmt(bill.grossWeight)} kg &middot; Tare {fmt(bill.tareWeight)} kg &middot; <strong>Net {fmt(bill.materialWeight)} kg</strong></p>
        {bill.supervisorName && <p>Grading supervisor: {bill.supervisorName}</p>}
        {bill.remarks && <p>Remarks: {bill.remarks}</p>}
      </div>
    );
  }

  if (kind === 'invoice') {
    const total = bill.items.reduce((s, it) => s + amount(it), 0);
    return (
      <div className="wms-print">
        {head(bill.transactionType === 'Sales' ? 'Detail Invoice Slip' : 'Invoice Slip')}
        <table className="wms-print__items">
          <thead><tr><th>#</th><th>Material</th><th>Net (kg)</th><th>Rate</th><th>Rate Adjust</th><th>Final Rate</th><th>Amount</th></tr></thead>
          <tbody>{bill.items.map((it, i) => <tr key={it.id}><td>{i + 1}</td><td>{it.materialName}</td><td>{fmt(it.materialWeight)}</td><td>{fmt(it.rate)}</td><td>{fmt(it.rateAdjust)}</td><td>{fmt(it.finalRate)}</td><td>{fmt(amount(it))}</td></tr>)}</tbody>
          <tfoot><tr><th colSpan={2}>Total</th><th>{fmt(bill.materialWeight)}</th><th colSpan={3} /><th>{fmt(total)}</th></tr></tfoot>
        </table>
        {bill.remarks && <p>Remarks: {bill.remarks}</p>}
      </div>
    );
  }

  if (kind === 'image-sorting') {
    return (
      <div className="wms-print">
        {head('Sorting Bill (with images)')}
        <table className="wms-print__items">
          <thead><tr><th>#</th><th>Material</th><th>Net (kg)</th><th>Image</th></tr></thead>
          <tbody>{bill.items.map((it, i) => <tr key={it.id} style={{ height: 120 }}><td>{i + 1}</td><td>{it.materialName}</td><td>{fmt(it.materialWeight)}</td><td /></tr>)}</tbody>
        </table>
      </div>
    );
  }

  // blank sorting bill: one empty ruled page per requested page
  return (
    <div className="wms-print">
      {Array.from({ length: pages }, (_, p) => (
        <div key={p} className="wms-print__page">
          {head(`Sorting Bill (blank) - page ${p + 1} of ${pages}`)}
          <table className="wms-print__items">
            <thead><tr><th>Sno</th><th>Material</th><th>Weight (kg)</th><th>Remarks</th></tr></thead>
            <tbody>{Array.from({ length: 18 }, (_, i) => <tr key={i} style={{ height: 30 }}><td>{i + 1}</td><td /><td /><td /></tr>)}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function BillPrint({ crumb, label, type, kind, withPages }) {
  const [no, setNo] = useState('');
  const [pages, setPages] = useState('1');
  const [slip, setSlip] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const download = async (e) => {
    e.preventDefault();
    setMsg(null);
    const q = no.trim();
    if (!q) return setMsg({ type: 'error', text: `Enter the ${label.toLowerCase()}.` });
    const n = Math.trunc(num(pages));
    if (withPages && (n < 1 || n > 50)) return setMsg({ type: 'error', text: 'No of Pages must be between 1 and 50.' });
    setBusy(true);
    try {
      const found = (await wmsService.list(q)).find((w) => w.billNo.toLowerCase() === q.toLowerCase());
      if (!found) throw new Error(`${label} ${q} not found.`);
      if (found.transactionType !== type) throw new Error(`${q} is a ${found.transactionType} bill, not a ${type} bill.`);
      const bill = await wmsService.get(found.id);
      printSlip(setSlip, { bill, pages: n });
      setMsg({ type: 'ok', text: 'The print window is open. To keep a PDF, choose "Save as PDF" as the printer.' });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.message || err.message || 'Could not prepare the document.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wbc">
      <div className="wbc__crumb">{crumb}</div>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <form className="wbc__panel wsx__filters" onSubmit={download}>
        <div className="wsx__field"><label htmlFor="bp-no">{label}</label><input id="bp-no" value={no} onChange={(e) => setNo(e.target.value)} maxLength={40} placeholder="e.g. BH/GP/2627/00005" /></div>
        {withPages && (
          <div className="wsx__field"><label htmlFor="bp-pages">No of Pages</label><input id="bp-pages" type="number" min="1" max="50" value={pages} onChange={(e) => setPages(e.target.value)} /></div>
        )}
        <div className="wbc__btns"><button type="submit" className="wbc__btn wbc__btn--blue" disabled={busy}>Download</button></div>
      </form>
      {slip && <Document kind={kind} bill={slip.bill} pages={slip.pages} />}
    </div>
  );
}

export const PurchaseImageSortingBill = () => <BillPrint crumb="Print > Purchase > Image Sorting Bill>" label="Bill Number" type="Purchase" kind="image-sorting" />;
export const PurchaseBlankSortingBill = () => <BillPrint crumb="Print > Purchase > Blank Sorting Bill>" label="Bill Number" type="Purchase" kind="blank-sorting" withPages />;
export const PurchaseWeighmentSlip = () => <BillPrint crumb="Print > Purchase > Weighment Slip>" label="Bill Number" type="Purchase" kind="weighment" />;
export const PurchaseInvoiceSlip = () => <BillPrint crumb="Print > Purchase > Invoice Slip>" label="Bill Number" type="Purchase" kind="invoice" />;
export const SalesWeighmentSlip = () => <BillPrint crumb="Print > Sales > Weighment Slip>" label="Invoice Number" type="Sales" kind="weighment" />;
export const SalesDetailInvoiceSlip = () => <BillPrint crumb="Print > Sales > Detail Invoice Slip>" label="Invoice Number" type="Sales" kind="invoice" />;
