import { useRef, useState } from 'react';
import { PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import SheetTable from './SheetTable';
import TableReportActions from '../../../components/report-actions/TableReportActions';
import { today } from './format';
import '../../wms/wms.css';

const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '');

const COLUMNS = [
  { key: 'sno', label: 'Sno' },
  { key: 'invNo', label: 'Inv No' },
  { key: 'loadDate', label: 'Load Date' },
  { key: 'lorryNo', label: 'Lorry No' },
  { key: 'transportName', label: 'Transport Name (Despatch Through)' },
  { key: 'millName', label: 'Mill Name' },
  { key: 'materialName', label: 'Material Name' },
  { key: 'totalTonage', label: 'Total Tonage', align: 'right', total: true },
  { key: 'deduction', label: 'Deduction', align: 'right' },
  { key: 'perTon', label: 'Per Ton', align: 'right' },
  { key: 'roundOff', label: 'Round Off', align: 'right' },
  { key: 'totalAmount', label: 'Total Amount', align: 'right', total: true },
  { key: 'loadCharge', label: 'Load Charge', align: 'right', total: true },
  { key: 'lorryAdv', label: 'Lorry Adv', align: 'right', total: true },
  { key: 'secondWeighment', label: 'Second Weighment', align: 'right' },
  { key: 'advPayable', label: 'Advance/ Bal Payable', align: 'right', total: true },
  { key: 'lorryBal', label: 'Lorry Bal', align: 'right', total: true },
  { key: 'balPayDate', label: 'Bal Pay Date' },
  { key: 'advBal', label: 'Adv Bal', align: 'right' },
  { key: 'accountName', label: 'Acc Name' },
  { key: 'accountNumber', label: 'Acc Number' },
  { key: 'ifscCode', label: 'IFSCCode' },
  { key: 'vehNo', label: 'Veh No' },
  { key: 'vendorCode', label: 'Transport Vendor Code' },
];

export default function LoadSheetReport() {
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const [balance, setBalance] = useState('');
  const [rows, setRows] = useState(null);
  const [shown, setShown] = useState({ from: '', to: '' }); // the dates the rows belong to
  const [msg, setMsg] = useState(null);
  const box = useRef(null);

  const search = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      const data = await wmsService.loadSheets({ from, to, balance });
      setShown({ from, to });
      setRows(data.map((r, i) => ({ ...r, sno: i + 1, loadDate: fmtDate(r.loadDate), balPayDate: fmtDate(r.balPayDate) })));
    } catch (err) {
      setMsg({ type: 'error', text: getErrorMessage(err, 'Could not load the report.') });
    }
  };

  return (
    <div className="wbc">
      <PageHeader title="Load Sheet Report" subtitle="Load sheets of the chosen dates, with their totals" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <form className="wbc__panel wsx__filters" onSubmit={search}>
        <div className="wsx__field"><label htmlFor="lr-from">From Date</label><input id="lr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="wsx__field"><label htmlFor="lr-to">To Date</label><input id="lr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="wsx__field">
          <label htmlFor="lr-bal">Lorry Balance</label>
          <select id="lr-bal" value={balance} onChange={(e) => setBalance(e.target.value)}>
            <option value="">All</option><option value="pending">Pending</option><option value="paid">Paid</option>
          </select>
        </div>
        <div className="wbc__btns"><button type="submit" className="wbc__btn wbc__btn--navy">Search</button></div>
      </form>
      {rows && (
        <div className="wbc__panel" ref={box}>
          <TableReportActions box={box} title="Load Sheet Report" dates={shown} />
          <div className="wsx__title">Load Sheet Report &middot; {fmtDate(shown.from)} to {fmtDate(shown.to)}</div>
          <SheetTable columns={COLUMNS} rows={rows} />
        </div>
      )}
    </div>
  );
}
