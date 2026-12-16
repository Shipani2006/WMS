import { useEffect, useState } from 'react';
import { wmsService } from '../../wms/wmsService';
import SheetTable from './SheetTable';
import { fmt, fmtDate, monthStart, today } from './format';
import '../../wms/wms.css';

const COMPANY = 'CLARITAS RECYCLERS PRIVATE LIMITED';

function ReportShell({ crumb, title, load, columns, mapRows }) {
  const [locations, setLocations] = useState([]);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [loc, setLoc] = useState('0');
  const [rows, setRows] = useState(null);
  const [shown, setShown] = useState({ from, to, loc: 'All' });
  const [msg, setMsg] = useState(null);

  useEffect(() => { wmsService.vanOptions().then((o) => setLocations(o.locations)).catch(() => {}); }, []);

  const search = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      const data = await load({ from, to, locationId: loc });
      setRows(mapRows(data));
      setShown({ from, to, loc: loc === '0' ? 'All' : locations.find((l) => String(l.id) === loc)?.name || '' });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.message || 'Could not load the report.' });
    }
  };

  return (
    <div className="wbc">
      <div className="wbc__crumb">{crumb}</div>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <form className="wbc__panel wsx__filters" onSubmit={search}>
        <div className="wsx__field"><label htmlFor="vr-from">From Date</label><input id="vr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="wsx__field"><label htmlFor="vr-to">To Date</label><input id="vr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="wsx__field">
          <label htmlFor="vr-loc">Branch Filter</label>
          <select id="vr-loc" value={loc} onChange={(e) => setLoc(e.target.value)}>
            <option value="0">All</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        <div className="wbc__btns"><button type="submit" className="wbc__btn wbc__btn--navy">Search</button></div>
      </form>
      {rows && (
        <div className="wbc__panel">
          <div className="wsx__title">Company Name : {COMPANY}</div>
          <div className="wsx__title">{title}</div>
          <div>Branch Name : {shown.loc} &nbsp; From - {fmtDate(shown.from)} &nbsp; To - {fmtDate(shown.to)}</div>
          <SheetTable columns={columns} rows={rows} rowKey="sno" />
        </div>
      )}
    </div>
  );
}

const money = (r, k) => fmt(r[k]);

export function VanDetailReport() {
  const columns = [
    { key: 'dateText', label: 'Date' },
    { key: 'branch', label: 'Branch' },
    { key: 'vendor', label: 'Name Of The Vendor' },
    { key: 'kgs', label: 'No Of Kgs', align: 'right', total: true, render: (r) => money(r, 'kgs') },
    { key: 'godownCost', label: 'Cost of Godown Purchase', align: 'right', total: true, render: (r) => money(r, 'godownCost') },
    { key: 'vanCost', label: 'Cost Of Van Purchase', align: 'right', total: true, render: (r) => money(r, 'vanCost') },
    { key: 'expenses', label: 'Expenses On Van Purchases', align: 'right', total: true, render: (r) => money(r, 'expenses') },
    { key: 'totalVanCost', label: 'Total Cost of Van Purchase', align: 'right', total: true, render: (r) => money(r, 'totalVanCost') },
    { key: 'profit', label: 'Profit and Loss(Net)', align: 'right', total: true, render: (r) => money(r, 'profit') },
  ];
  return (
    <ReportShell crumb="Van > Reports > Detail Report>" title="Van Sheet Report" load={wmsService.vanDetailReport} columns={columns}
      mapRows={(d) => d.map((r, i) => ({ ...r, sno: i + 1, dateText: fmtDate(r.date) }))} />
  );
}

export function VanMonthlyReport() {
  const columns = [
    { key: 'month', label: 'Month', render: (r) => `${r.month} ${r.year}` },
    { key: 'branch', label: 'Branch' },
    { key: 'kgs', label: 'No Of Kgs', align: 'right', total: true, render: (r) => money(r, 'kgs') },
    { key: 'profit', label: 'Profit/Loss', align: 'right', total: true, render: (r) => money(r, 'profit') },
  ];
  return (
    <ReportShell crumb="Van > Reports > Monthly Summary Report>" title="Van Sheet Monthly Report" load={wmsService.vanMonthlyReport} columns={columns}
      mapRows={(d) => d.map((r, i) => ({ ...r, sno: i + 1 }))} />
  );
}
