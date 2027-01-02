import { BillMarks } from './weighbridge';

/** The printed weighment bill, laid out like the one the weighbridge desktop app prints. */
const PLACES = { CH: 'Cheemasandra', MV: 'Madhavaram', KD: 'Kundrathur', PD: 'Puducherry', CO: 'Coimbatore', HA: 'Harlur', TJ: 'Thanjavur', DA: 'Dasanapura', WG: 'Wagholi', BH: 'Bhosari', HY: 'Hyderabad' };
const pad = (n) => String(n).padStart(2, '0');
const date = (v) => { const d = new Date(v); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const time = (v) => (v ? new Date(v).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const kg = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2, useGrouping: false });

export default function WeighmentSlip({ bill }) {
  const sale = bill.transactionType === 'Sales';
  const code = String(bill.billNo).split('/')[0];
  const rows = [
    [['Date', date(bill.createdAt)], ['Login', bill.createdBy]],
    [[`${sale ? 'Customer' : 'Vendor'} Name/Code`, bill.partyName], ['Grd . Supervisor Name', bill.supervisorName]],
    [['Vehicle No', bill.vehicleNumber], ['Driver Name', '']],
    [[`${sale ? 'Sales' : 'Purchase'} Mode`, bill.locationType], ['In Time', time(bill.inTime)]],
    [['Godown', PLACES[code] || code], ['Out Time', time(bill.outTime)]],
    [['Bill No', bill.billNo], ['', '']],
  ];
  const shot = (leg, n) => bill.photos?.find((p) => p.leg === leg && p.camera === n)?.dataUrl;
  const legBoxes = (leg) => [1, 2].map((n) => (
    <div key={n} className="wms-slip__photo">{shot(leg, n) && <img src={shot(leg, n)} alt={`${leg} camera ${n}`} />}</div>
  ));
  // no camera weighs one material on its own yet: those boxes stay empty
  const boxes = (n) => Array.from({ length: n }, (_, i) => <div key={i} className="wms-slip__photo" />);

  return (
    <div className="wms-print wms-slip">
      <header className="wms-slip__head">
        <div>
          <h2>CLARITAS RECYCLERS PRIVATE LIMITED</h2>
          <p>System Generated Material Sorting Bill</p>
        </div>
        <img src="/brand/claritas-logo-print.svg" alt="Claritas Recyclers" />
      </header>
      <BillMarks bill={bill} />
      <section className="wms-slip__facts">
        {rows.map((row, i) => row.map(([label, value], j) => (
          <p key={`${i}-${j}`}><b>{label && `${label}:`}</b><span>{value}</span></p>
        )))}
      </section>
      <div className="wms-slip__weights">
        <span><b>Load Weight :</b> {kg(bill.grossWeight)}</span>
        <span><b>Net Weight :</b> {kg(bill.materialWeight)}</span>
        <span><b>Empty Weight :</b> {kg(bill.tareWeight)}</span>
      </div>
      <div className="wms-slip__photos">
        <div><h3>LOAD PHOTOS</h3><div>{legBoxes('Load')}</div></div>
        <div><h3>EMPTY PHOTOS</h3><div>{legBoxes('Empty')}</div></div>
      </div>
      <h3 className="wms-slip__title">TRANSACTION DETAILS</h3>
      <div className="wms-slip__items">
        {bill.items.map((it, i) => (
          <div key={it.id} className="wms-slip__item">
            <p><span>{i + 1}</span><span>{it.materialName}{it.bales ? ` (${it.bales} bales)` : ''}</span><span>{kg(it.materialWeight)}</span></p>
            <div>{boxes(2)}</div>
          </div>
        ))}
      </div>
      {bill.remarks && <p className="wms-slip__remarks"><b>Remarks:</b> {bill.remarks}</p>}
      <footer className="wms-slip__foot">
        <b>WMS Username (1Ton):</b>
        <span><b>Submitted By:</b> {String(bill.createdBy || '').toUpperCase()}</span>
      </footer>
    </div>
  );
}
