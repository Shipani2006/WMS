import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Info, Search } from 'lucide-react';
import { Alert, PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import BillDocument from './BillDocs';
import { num, printSlip } from './format';
import './BillPrint.css';

/** A small picture of the sheet this screen prints, so the shape is clear before anything is downloaded. */
function SheetPreview({ kind, pages }) {
  const sorting = kind === 'image-sorting' || kind === 'blank-sorting';
  const rows = kind === 'blank-sorting' ? 9 : 4;
  return (
    <div className="bp__paper" aria-hidden="true">
      <div className="bp__sheet">
        <div className="bp__p-head"><span /><span /></div>
        <div className="bp__p-facts">{Array.from({ length: 8 }, (_, i) => <span key={i} />)}</div>
        {sorting && <div className="bp__p-strip">{Array.from({ length: 6 }, (_, i) => <span key={i} />)}</div>}
        {kind === 'image-sorting' && <div className="bp__p-photos"><span /><span /></div>}
        <div className={`bp__p-rows${kind === 'blank-sorting' ? ' bp__p-rows--ruled' : ''}`}>
          {Array.from({ length: rows }, (_, i) => <span key={i} />)}
        </div>
        <div className="bp__p-foot"><span /><span /></div>
      </div>
      {pages > 1 && <p className="bp__paper-count">{pages} pages</p>}
    </div>
  );
}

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
      const bill = await wmsService.billByNumber(q);
      if (bill.transactionType !== type) throw new Error(`${q} is a ${bill.transactionType} bill, not a ${type} bill.`);
      if (bill.imported && /invoice/.test(kind)) throw new Error(`${q} came from the old software, which sent no rates, so an invoice cannot be printed for it.`);
      // the image sheet carries the vehicle photos; the others do not, so only
      // that one pays for fetching them
      if (bill.id && (kind === 'image-sorting' || kind === 'weighment')) {
        try { bill.photos = await wmsService.billPhotos(bill.id, true); } catch { bill.photos = []; }
      }
      await printSlip(setSlip, { bill, pages: n });
      setMsg({ tone: 'success', text: 'The print window is open. To keep a PDF, choose "Save as PDF" as the printer.' });
    } catch (err) {
      // our own checks above throw a plain Error whose words are the reason
      setMsg({ tone: 'danger', text: getErrorMessage(err, (!err.request && err.message) || 'Could not prepare the document.') });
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
            <span className="bp__icon" aria-hidden="true"><FileText size={18} /></span>
            <h2 className="bp__card-title">Generate document</h2>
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

        <aside className="bp__card bp__side" aria-label="What this screen prints">
          <header className="bp__side-head">
            <h3>What you get</h3>
            <span className="bp__tag">{type}</span>
          </header>
          <SheetPreview kind={kind} pages={withPages ? Math.trunc(num(pages)) || 1 : 1} />
          <p className="bp__side-text">{outputs}</p>
          <ol className="bp__steps">
            <li>Enter the {label.toLowerCase()}</li>
            <li>Press Download</li>
            <li>Choose "Save as PDF" to keep it</li>
          </ol>
          <p className="bp__note"><Info size={16} aria-hidden="true" /><span>Only {type.toLowerCase()} bills are accepted on this screen.</span></p>
        </aside>
      </div>
      {slip && createPortal(<BillDocument kind={kind} bill={slip.bill} pages={slip.pages} />, document.body)}
    </div>
  );
}

export const PurchaseImageSortingBill = () => <BillPrint title="Image Sorting Bill" intro="Sorting bill with the weights, each material and space for photos" outputs="The sorting bill with each material and its weight." label="Bill Number" type="Purchase" kind="image-sorting" />;
export const PurchaseBlankSortingBill = () => <BillPrint title="Blank Sorting Bill" intro="Empty sorting sheets for the bill, ready to fill by hand" outputs="One blank ruled sheet per page, headed with the bill details." label="Bill Number" type="Purchase" kind="blank-sorting" withPages />;
export const PurchaseWeighmentSlip = () => <BillPrint title="Weighment Slip" intro="Gross, tare and net weights of the bill" outputs="The weighment receipt with each material and its quantity." label="Bill Number" type="Purchase" kind="weighment" />;
export const PurchaseInvoiceSlip = () => <BillPrint title="Invoice Slip" intro="Materials, rates and the bill amount" outputs="The invoice slip with rate, final rate and amount per material." label="Bill Number" type="Purchase" kind="invoice" />;
export const SalesWeighmentSlip = () => <BillPrint title="Weighment Slip" intro="Gross, tare and net weights of the invoice" outputs="The weighment slip with load, empty and net weight and their times." label="Invoice Number" type="Sales" kind="weighment" />;
export const SalesDetailInvoiceSlip = () => <BillPrint title="Detail Invoice Slip" intro="The bales and materials of the invoice" outputs="The invoice slip with each bale, its QR date and quantity." label="Invoice Number" type="Sales" kind="invoice" />;
