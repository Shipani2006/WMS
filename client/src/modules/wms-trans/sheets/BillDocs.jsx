/** The six documents of the Print screens, laid out like the ones the old weighbridge software prints. */
import { BillMarks } from '../../wms/weighbridge';
import './BillDocs.css';

const COMPANY = 'CLARITAS RECYCLERS PRIVATE LIMITED';
const COMPANY_SHORT = 'CLARITAS RECYCLERS PVT. LTD.';
const COMPLAINT_NO = '9940093113';
const PLACES = { CH: 'Cheemasandra', MV: 'Madhavaram', KD: 'Kundrathur', PD: 'Puducherry', CO: 'Coimbatore', HA: 'Harlur', TJ: 'Thanjavur', DA: 'Dasanapura', WG: 'Wagholi', BH: 'Bhosari', HY: 'Hyderabad' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pad = (n) => String(n).padStart(2, '0');
const kg = (n) => String(Math.round(num(n) * 100) / 100);
const grouped = (n) => num(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = (n) => num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// moisture is not paid for (the same sum as the invoice of the Weighment Entry screen)
const amount = (it) => Math.round(Math.max(0, num(it.materialWeight) - num(it.moisture)) * num(it.finalRate) * 100) / 100;

const clock = (d, secs) => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())}${secs ? `:${pad(d.getSeconds())}` : ''} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const time = (v) => (v ? clock(new Date(v), true) : '');
const dotDate = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const dashDate = (d) => `${pad(d.getDate())}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
const slipStamp = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return `${pad(d.getDate())}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(2)}\u00a0\u00a0${clock(d, true).replace(/^0/, '').replace(' ', '')}`;
};

const inTime = (bill) => bill.inTime || bill.createdAt;
const place = (bill) => { const code = String(bill.billNo).split('/')[0]; return PLACES[code] || code; };
// a purchase arrives loaded and leaves empty; a sale is the other way round
const loadTime = (bill) => (bill.transactionType === 'Sales' ? bill.outTime : inTime(bill));
const emptyTime = (bill) => (bill.transactionType === 'Sales' ? inTime(bill) : bill.outTime);

/**
 * A band of vehicle photos. Two cells, as the old printed bill has, filled by
 * camera number so a missing camera leaves its own cell empty rather than
 * shifting the other one across. The time is printed under each picture: on a
 * bill used as evidence, a photo with no time says little.
 */
function PhotoBand({ title, leg, photos }) {
  const of = (n) => photos.find((p) => p.leg === leg && p.camera === n);
  return (
    <div>
      <p>{title}</p>
      <div className="bd-grid bd-cells">
        {[1, 2].map((n) => {
          const p = of(n);
          return (
            <span key={n}>
              {p?.dataUrl && <img src={p.dataUrl} alt="" />}
              {p?.takenAt && <em>{slipStamp(p.takenAt)}</em>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ---- Sales > Weighment Slip (landscape) ---- */
function SalesWeighment({ bill }) {
  const row = (label, value, when) => <tr><th>{label}</th><td>{value}</td><td>{when}</td></tr>;
  return (
    <div className="bd bd--wide">
      <h1>{COMPANY}</h1>
      <p className="bd-sub">Weighment Slip</p>
      <div className="bd-wslip">
        <table><tbody>
          {row('Invoice No', bill.billNo)}
          {row('Vehicle No', bill.vehicleNumber)}
          <tr><th>Customer Name</th><td colSpan={2}>{bill.partyName}</td></tr>
          {row('Load Weight', kg(bill.grossWeight), slipStamp(loadTime(bill)))}
          {row('Empty Weight', kg(bill.tareWeight), slipStamp(emptyTime(bill)))}
          {row('Net Weight', kg(bill.materialWeight))}
        </tbody></table>
      </div>
      <div className="bd-photos4">
        {['Load', 'Empty'].flatMap((leg) => [1, 2].map((n) => {
          const src = bill.photos?.find((p) => p.leg === leg && p.camera === n)?.dataUrl;
          return src ? <img key={`${leg}${n}`} src={src} alt={`${leg} camera ${n}`} /> : <span key={`${leg}${n}`} />;
        }))}
      </div>
    </div>
  );
}

/* ---- Sales > Detail Invoice Slip ---- */
function SalesInvoice({ bill }) {
  // one line per scanned bale; a material without scanned bales prints as one line
  const bales = bill.baleList || [];
  const scanned = new Set(bales.map((b) => b.materialName));
  const lines = [
    ...bales.map((b) => ({ name: b.materialName, bale: b.baleNo, qr: b.qrDate, qty: b.weight })),
    ...bill.items.filter((it) => !scanned.has(it.materialName)).map((it) => ({ name: it.materialName, bale: it.bales ? `${it.bales} bales` : '', qr: '', qty: it.materialWeight })),
  ];
  // what a material weighed beyond (or under) its scanned bales gets its own line, so the lines add up
  for (const name of scanned) {
    const own = bill.items.filter((it) => it.materialName === name);
    if (!own.length) continue;
    const rest = Math.round((own.reduce((s, it) => s + num(it.materialWeight), 0) - bales.filter((b) => b.materialName === name).reduce((s, b) => s + num(b.weight), 0)) * 100) / 100;
    if (rest) lines.push({ name, bale: rest > 0 ? 'Not scanned' : 'Weighbridge difference', qr: '', qty: rest });
  }
  const fact = (label, value) => <p><span>{label}</span><span>{value}</span></p>;
  return (
    <div className="bd">
      <h1>{COMPANY}</h1>
      <p className="bd-sub bd-sub--bold">Invoice Slip</p>
      <div className="bd-inv">
        <div>
          {fact('Invoice No', bill.billNo)}
          {fact('Vehicle No', bill.vehicleNumber)}
          {fact('Invoice Date', dotDate(new Date(bill.createdAt)).replace(/\./g, '/'))}
          {fact('Customer Name', bill.partyName)}
        </div>
        <div>
          {fact('Load Weight', kg(bill.grossWeight))}
          {fact('Empty Weight', kg(bill.tareWeight))}
          {fact('Net Weight', kg(bill.materialWeight))}
        </div>
      </div>
      <table className="bd-bales">
        <thead><tr><th>Sno</th><th>Item Name</th><th>Bale No</th><th>QrDate</th><th>Qty</th></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={i}><td>{i + 1}</td><td>{l.name}</td><td>{l.bale}</td><td>{l.qr}</td><td>{kg(l.qty)}</td></tr>)}</tbody>
      </table>
      <p className="bd-total"><b>Total Kgs</b><span>{kg(bill.materialWeight)}</span></p>
    </div>
  );
}

/* ---- Purchase sorting bills (framed sheet) ---- */
function SortingHead({ bill, blank, photos = [] }) {
  const fact = (label, value) => <p><span>{label}</span><span>{value}</span></p>;
  const colon = blank ? ':' : '';
  return (
    <>
      <header className={blank ? 'bd-shead bd-shead--blank' : 'bd-shead'}>
        {/* the blank sheet carries no logo: the company name takes the full width
            on one line, as the sorting bill is printed */}
        {!blank && <img className="bd-slogo" src="/brand/claritas-logo-print.svg" alt="" />}
        <h1>{COMPANY}</h1>
        {/* the two sheets carry different titles, as the old software prints them */}
        <h2>{blank ? 'SORTING BILL' : 'System Generated Material Sorting Bill'}</h2>
      </header>
      <div className="bd-sfacts">
        <div>
          {fact(`Date${colon}`, dotDate(new Date(bill.createdAt)))}
          {fact('Vendor Name/Code:', bill.partyName)}
          {fact('Vehicle No:', bill.vehicleNumber)}
          {blank ? fact('In Time:', time(inTime(bill))) : fact('Purchase Mode:', bill.locationType)}
          {fact('Godown:', place(bill))}
          {fact(`Bill No${colon}`, bill.billNo)}
        </div>
        <div>
          {!blank && fact('Login', bill.createdBy)}
          {fact(blank ? 'Supervisor Name:' : 'Grd . Supervisor Name:', bill.supervisorName)}
          {/* the weighment has no driver of its own: only a van order records one */}
          {fact('Driver Name:', '')}
          {blank ? fact('Out Time:', '') : fact('In Time:', time(inTime(bill)))}
          {blank ? fact('Purchase Mode:', bill.locationType) : fact('Out Time:', time(bill.outTime))}
        </div>
      </div>
      <div className="bd-grid bd-weights">
        <span>Load Weight</span><span>{kg(bill.grossWeight)}</span>
        <span>Net Weight</span><span>{blank ? '' : kg(bill.materialWeight)}</span>
        <span>Empty Weight</span><span>{blank ? '' : kg(bill.tareWeight)}</span>
      </div>
      {/* The blank sheet carries the two load photos on the same six columns as the
          weights above, as the old software prints it. The cells print even when
          there is no photo: it is a form, and an empty box is part of the form. */}
      {blank && (
        <div className="bd-grid bd-sphotos">
          {[1, 2].map((n) => {
            const shot = photos.find((x) => x.leg === 'Load' && x.camera === n);
            return <span key={n}>{shot?.dataUrl && <img src={shot.dataUrl} alt="" />}</span>;
          })}
          <span /><span /><span /><span />
        </div>
      )}
      {/* photo bands, on the image sheet only; a cell with no photo prints empty */}
      {!blank && (
        <div className="bd-pbands">
          <PhotoBand title="LOAD PHOTOS" leg="Load" photos={photos} />
          <PhotoBand title="EMPTY PHOTOS" leg="Empty" photos={photos} />
        </div>
      )}
    </>
  );
}

const Signatures = ({ second }) => <footer className="bd-sign"><span>Supervisor Signature</span><span>{second}</span></footer>;

function ImageSorting({ bill }) {
  return (
    <div className="bd bd--framed">
      <div className="bd-frame">
        <SortingHead bill={bill} photos={bill.photos || []} />
        <p className="bd-sband">TRANSACTION DETAILS</p>
        <div className="bd-sitems">
          {bill.items.map((it, i) => (
            <div key={it.id} className="bd-sitem">
              <p><span>{i ? `1.${i}` : '1'}</span><span>{it.materialName}</span><span>{kg(it.materialWeight)}</span></p>
              <div className="bd-grid bd-cells"><span /><span /></div>
            </div>
          ))}
        </div>
        <footer className="bd-sign">
          <span>WMS Username ({bill.weighbridge || ''}):</span>
          <span>Submitted By:&nbsp; {String(bill.createdBy || '').toUpperCase()}</span>
        </footer>
      </div>
    </div>
  );
}

// each sheet holds 14 rows; the last one holds 12 and the Total line
function BlankSorting({ bill, pages }) {
  return Array.from({ length: pages }, (_, p) => {
    const last = p === pages - 1;
    return (
      <div key={p} className="bd bd--framed">
        <div className="bd-frame">
          <SortingHead bill={bill} blank photos={bill.photos || []} />
          <table className="bd-ruled">
            <thead><tr><th>Sno</th><th>Particulars</th><th>Weight in KGS</th><th>Remarks</th></tr></thead>
            <tbody>
              {Array.from({ length: last ? 12 : 14 }, (_, i) => <tr key={i}><td>{p * 14 + i + 1}</td><td /><td /><td /></tr>)}
              {last && <tr><td /><td>Total</td><td /><td /></tr>}
            </tbody>
          </table>
          <Signatures second="Manager Signature" />
        </div>
      </div>
    );
  });
}

/* ---- Purchase > Weighment Slip and Invoice Slip (receipt) ---- */
function Receipt({ bill, priced }) {
  const d = new Date(inTime(bill));
  const fact = (label, value) => <p><span>{label}</span><span>:</span><span>{value}</span></p>;
  const total = bill.items.reduce((s, it) => s + amount(it), 0);
  return (
    <div className={priced ? 'bd bd-receipt bd-receipt--priced' : 'bd bd-receipt'}>
      <h1>{COMPANY_SHORT}</h1>
      <p className="bd-small">Complaint No: {COMPLAINT_NO}</p>
      <p className="bd-center">{place(bill)}</p>
      <p className="bd-center">{bill.transactionType}</p>
      <div className="bd-rfacts">
        {fact('Bill No', bill.billNo)}
        {fact('Date & time', `${dashDate(d)} ${clock(d)}`)}
        {fact('Name', String(bill.partyName || '').toUpperCase())}
        {fact('Vehicle No', bill.vehicleNumber)}
      </div>
      <p className="bd-rweights">
        <span>Gross Wt :&emsp;{kg(bill.grossWeight)}</span>
        <span>Tar Wt :&emsp;{kg(bill.tareWeight)}</span>
        <span>Net Wt :&emsp;{kg(bill.materialWeight)}</span>
      </p>
      <table className="bd-ritems">
        <thead>
          {priced
            ? <tr><th>SI.No</th><th>Name</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>
            : <tr><th>S.No</th><th>Material Name</th><th>Quantity</th></tr>}
        </thead>
        <tbody>
          {bill.items.map((it, i) => (
            <tr key={it.id}>
              <td>{i + 1}</td><td>{it.materialName}{priced && num(it.moisture) > 0 && ` (less moisture ${kg(it.moisture)} kg)`}</td><td>{kg(it.materialWeight)}</td>
              {priced && <><td>{money(it.finalRate)}</td><td>{money(amount(it))}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      {priced
        ? <p className="bd-rtotal"><span>Total Kg :&emsp;{grouped(bill.materialWeight)}</span><span>Total Amt:&emsp;{money(total)}</span></p>
        : <p className="bd-rtotal bd-rtotal--qty"><span>Total (Kg) :</span><span>{kg(bill.materialWeight)}</span></p>}
      <p className="bd-rsign"><span>Vendor Signature</span><span>Authorized Signature</span></p>
      <p className="bd-center">THANK YOU VISIT AGAIN</p>
    </div>
  );
}

export default function BillDocument({ kind, bill, pages }) {
  const sale = bill.transactionType === 'Sales';
  return (
    <div className="bill-doc">
      <BillMarks bill={bill} />
      {kind === 'weighment' && sale && <SalesWeighment bill={bill} />}
      {kind === 'invoice' && sale && <SalesInvoice bill={bill} />}
      {kind === 'weighment' && !sale && <Receipt bill={bill} />}
      {kind === 'invoice' && !sale && <Receipt bill={bill} priced />}
      {kind === 'image-sorting' && <ImageSorting bill={bill} />}
      {kind === 'blank-sorting' && <BlankSorting bill={bill} pages={pages} />}
    </div>
  );
}
