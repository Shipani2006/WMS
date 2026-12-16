/** Dashboard: today / this month at a glance for WMS bills and Van purchases. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, FileText, IndianRupee, Scale, Truck, Users } from 'lucide-react';
import { Alert, Card, Loader, PageHeader, StatCard } from '../../components/ui-kit';
import { dashboardService } from './dashboardService';
import './DashboardPage.css';

const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
const tons = (kg) => `${fmt(kg / 1000, 2)} t`;
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const short = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

/** % change vs last month, as a StatCard trend. */
function trendOf(cur, prev) {
  if (!prev) return undefined;
  const pct = ((cur - prev) / prev) * 100;
  return { value: `${Math.abs(pct).toFixed(0)}%`, direction: pct < 0 ? 'down' : 'up', good: pct >= 0, label: 'vs same days last month' };
}

function BarChart({ data, valueKey, label }) {
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  return (
    <div className="dash__bars" role="img" aria-label={label}>
      {data.map((d) => (
        <div className="dash__bar" key={d.date} title={`${dmy(d.date)}: ${fmt(d[valueKey])}`}>
          <span className="dash__bar-fill" style={{ height: `${(d[valueKey] / max) * 100}%` }} />
          <span className="dash__bar-label">{short(d.date)}</span>
        </div>
      ))}
    </div>
  );
}

function RankList({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.kg));
  if (!rows.length) return <p className="dash__empty">{empty}</p>;
  return (
    <ul className="dash__rank">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="dash__rank-top"><span>{r.name}</span><strong>{tons(r.kg)}</strong></div>
          <div className="dash__rank-track"><span style={{ width: `${(r.kg / max) * 100}%` }} /></div>
          <small>{fmt(r.bills)} bills</small>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardPage() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    dashboardService.get().then(setD).catch((e) => setError(e?.response?.data?.message || 'Could not load the dashboard.'));
  }, []);

  if (error) return <div><PageHeader title="Dashboard" /><Alert tone="danger">{error}</Alert></div>;
  if (!d) return <div><PageHeader title="Dashboard" /><Loader /></div>;

  const monthName = new Date(`${d.asOf}T00:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <div className="dash">
      <PageHeader title="Dashboard" subtitle={`Overview as of ${dmy(d.asOf)}`} />

      <div className="dash__stats">
        <StatCard label="Bills today" value={fmt(d.today.bills)} icon={FileText} tone="primary" sparkline={d.trend.map((t) => t.bills)} />
        <StatCard label="Net weight today" value={tons(d.today.kg)} icon={Scale} tone="success" sparkline={d.trend.map((t) => t.kg)} />
        <StatCard label="Bills this month" value={fmt(d.month.bills)} icon={Boxes} tone="primary" trend={trendOf(d.month.bills, d.prevMonth.bills)} />
        <StatCard label="Net weight this month" value={tons(d.month.kg)} icon={Scale} tone="success" trend={trendOf(d.month.kg, d.prevMonth.kg)} />
        <StatCard label="Van profit this month" value={`₹ ${fmt(d.van.profit)}`} icon={IndianRupee} tone={d.van.profit < 0 ? 'danger' : 'success'} />
        <StatCard label="Open van orders" value={fmt(d.van.openOrders)} icon={Truck} tone="warning" />
        <StatCard label="Van sheets in draft" value={fmt(d.van.draftSheets)} icon={FileText} tone="warning" />
        <StatCard label="Vendors / Customers" value={`${fmt(d.partners.vendors)} / ${fmt(d.partners.customers)}`} icon={Users} tone="primary" />
      </div>

      <div className="dash__row">
        <Card title="Net weight, last 14 days (kg)"><BarChart data={d.trend} valueKey="kg" label="Net weight per day" /></Card>
        <Card title="Bills, last 14 days"><BarChart data={d.trend} valueKey="bills" label="Bills per day" /></Card>
      </div>

      <div className="dash__row">
        <Card title={`Net weight by location – ${monthName}`}><RankList rows={d.byLocation} empty="No bills this month." /></Card>
        <Card title={`Net weight by bill type – ${monthName}`}><RankList rows={d.byType} empty="No bills this month." /></Card>
      </div>

      <Card title="Recent bills" action={<Link to="/wms-trans/reports/detail">View all</Link>}>
        <div className="dash__table-wrap">
          <table className="grid-table dash__table">
            <thead><tr><th>Date</th><th>Bill No</th><th>Type</th><th>Location</th><th>Vehicle</th><th>Party</th><th style={{ textAlign: 'right' }}>Net (kg)</th><th>Status</th></tr></thead>
            <tbody>
              {d.recent.map((r) => (
                <tr key={r.billNo}>
                  <td>{dmy(r.billDate)}</td><td>{r.billNo}</td><td>{r.pType}</td><td>{r.location}</td><td>{r.vehicleNo}</td><td>{r.partyName}</td>
                  <td style={{ textAlign: 'right' }}>{fmt(r.netWeight, 2)}</td><td>{r.status}</td>
                </tr>
              ))}
              {d.recent.length === 0 && <tr><td colSpan={8} className="dash__empty">No bills yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
