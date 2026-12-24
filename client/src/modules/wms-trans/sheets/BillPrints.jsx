import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Info, Search } from 'lucide-react';
import { Alert, PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import BillDocument from './BillDocs';
import { num, printSlip } from './format';
import './BillPrint.css';

function BillPrint({ title, intro, outputs, label, type, kind, withPages }) {
  const [no, setNo] = useState('');
  const [pages, setPages] = useState('2');
  const [slip, setSlip] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const setPageCount = (v) => setPages(String(Math.min(50, Math.max(1, Math.trunc(num(v)) || 1))));

  const download = async (e) => {
    e.preventDefault();
    setMsg(null);
    const q = no.trim();
    if (!q) return setMsg({ tone: 'danger', text: `Enter the ${label.toLowerCase()}.` });
    const n = Math.trunc(num(pages));
    if (withPages && (n < 1 || n > 50)) return setMsg({ tone: 'danger', text: 'No of Pages must be between 1 and 50.' });
    setBusy(true);
    try {
      const found = (await wmsService.list(q)).find((w) => w.billNo.toLowerCase() === q.toLowerCase());
      if (!found) throw new Error(`${label} ${q} not found.`);
      if (found.transactionType !== type) throw new Error(`${q} is a ${found.transactionType} bill, not a ${type} bill.`);
      const bill = await wmsService.get(found.id);
      printSlip(setSlip, { bill, pages: n });
      setMsg({ tone: 'success', text: 'The print window is open. To keep a PDF, choose "Save as PDF" as the printer.' });
    } catch (err) {
      setMsg({ tone: 'danger', text: err.response?.data?.message || err.message || 'Could not prepare the document.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bp">
      <PageHeader title={title} subtitle={intro} />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bp__layout">
        <section className="bp__card">
          <header className="bp__card-head">
            <span className="bp__icon" aria-hidden="true"><FileText size={20} /></span>
            <div><h2 className="bp__card-title">Generate document</h2><p className="bp__card-sub">Enter the details below to prepare the printout.</p></div>
          </header>
          <form className="bp__form" onSubmit={download} noValidate>
            <div className="bp__field">
              <label className="bp__label" htmlFor="bp-no">{label}<span>*</span></label>
              <div className="bp__control">
                <Search size={18} aria-hidden="true" />
                <input id="bp-no" className="bp__input" value={no} onChange={(e) => setNo(e.target.value)} maxLength={40} placeholder="e.g. BH/GP/2627/00005" autoComplete="off" autoFocus />
              </div>
              <span className="bp__hint">Type the number exactly as printed on the bill.</span>
            </div>
            {withPages && (
              <div className="bp__field">
                <label className="bp__label" htmlFor="bp-pages">No of Pages</label>
                <div className="bp__stepper">
                  <button type="button" aria-label="Fewer pages" disabled={num(pages) <= 1} onClick={() => setPageCount(num(pages) - 1)}>&minus;</button>
                  <input id="bp-pages" type="number" min="1" max="50" value={pages} onChange={(e) => setPages(e.target.value)} onBlur={(e) => setPageCount(e.target.value)} />
                  <button type="button" aria-label="More pages" disabled={num(pages) >= 50} onClick={() => setPageCount(num(pages) + 1)}>+</button>
                </div>
                <span className="bp__hint">Each page is a blank ruled sheet. Choose between 1 and 50.</span>
              </div>
            )}
            <div className="bp__actions">
              <button type="submit" className="bp__btn bp__btn--primary" disabled={busy}><Download size={18} aria-hidden="true" />{busy ? 'Preparing…' : 'Download'}</button>
              <button type="button" className="bp__btn bp__btn--ghost" disabled={busy} onClick={() => { setNo(''); setPages('2'); setMsg(null); setSlip(null); }}>Clear</button>
            </div>
          </form>
        </section>

        <aside className="bp__card bp__side" aria-label="How it works">
          <h3>How it works</h3>
          <ol className="bp__steps">
            <li><strong>Enter the number</strong>{label} of the {type.toLowerCase()} transaction.</li>
            <li><strong>Download</strong>{outputs}</li>
            <li><strong>Print or save</strong>Print it, or choose "Save as PDF" in the print window.</li>
          </ol>
          <p className="bp__note"><Info size={16} aria-hidden="true" /><span>Only {type.toLowerCase()} bills are accepted on this screen.</span></p>
        </aside>
      </div>
      {slip && createPortal(<BillDocument kind={kind} bill={slip.bill} pages={slip.pages} />, document.body)}
    </div>
  );
}

export const PurchaseImageSortingBill = () => <BillPrint title="Image Sorting Bill" intro="Print > Purchase — sorting bill with the weights, each material and space for photos." outputs="The sorting bill with each material and its weight." label="Bill Number" type="Purchase" kind="image-sorting" />;
export const PurchaseBlankSortingBill = () => <BillPrint title="Blank Sorting Bill" intro="Print > Purchase — empty sorting sheets for the bill, ready to fill by hand." outputs="One blank ruled sheet per page, headed with the bill details." label="Bill Number" type="Purchase" kind="blank-sorting" withPages />;
export const PurchaseWeighmentSlip = () => <BillPrint title="Weighment Slip" intro="Print > Purchase — gross, tare and net weights of the bill." outputs="The weighment receipt with each material and its quantity." label="Bill Number" type="Purchase" kind="weighment" />;
export const PurchaseInvoiceSlip = () => <BillPrint title="Invoice Slip" intro="Print > Purchase — materials, rates and the bill amount." outputs="The invoice slip with rate, final rate and amount per material." label="Bill Number" type="Purchase" kind="invoice" />;
export const SalesWeighmentSlip = () => <BillPrint title="Weighment Slip" intro="Print > Sales — gross, tare and net weights of the invoice." outputs="The weighment slip with load, empty and net weight and their times." label="Invoice Number" type="Sales" kind="weighment" />;
export const SalesDetailInvoiceSlip = () => <BillPrint title="Detail Invoice Slip" intro="Print > Sales — the bales and materials of the invoice." outputs="The invoice slip with each bale, its QR date and quantity." label="Invoice Number" type="Sales" kind="invoice" />;
