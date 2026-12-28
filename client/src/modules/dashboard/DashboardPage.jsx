/** Dashboard: operations overview of WMS bills and Van purchases. */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, FileText, IndianRupee, Scale, Truck, Users } from 'lucide-react';
import { Alert, Loader } from '../../components/ui-kit';
import { useAuth } from '../../context/AuthContext';
import { dashboardService } from './dashboardService';
import './DashboardPage.css';

const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
const tons = (kg) => fmt(kg / 1000, 1);
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const dayMonth = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const SERIES = ['#408dfb', '#16a34a', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#94a3b8'];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Change vs the same days last month, as a small chip. */
function Delta({ cur, prev, days }) {
  // a % change is only meaningful when last month has a real run of days to compare with
  if (!prev || days < 7) return <span className="kpi__note">No comparable data last month</span>;
  const pct = ((cur - prev) / prev) * 100;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="kpi__delta-row">
      <span className={`chip chip--${up ? 'up' : 'down'}`}><Icon size={13} aria-hidden="true" />{Math.abs(pct).toFixed(0)}%</span>
      <span className="kpi__note">vs same days last month</span>
    </span>
  );
}

function Kpi({ icon: Icon, tone, label, value, unit, children }) {
  return (
    <article className={`kpi kpi--${tone}`}>
      <div className="kpi__top"><span className="kpi__label">{label}</span><span className="kpi__icon"><Icon size={18} aria-hidden="true" /></span></div>
      <div className="kpi__value">{value}{unit && <small>{unit}</small>}</div>
      <div className="kpi__foot">{children}</div>
    </article>
  );
}

/** Area chart with gridlines, axis labels and a hover read-out. */
function AreaChart({ data, valueKey, format, unit }) {
  const [hover, setHover] = useState(null);
  const W = 720; const H = 260; const L = 46; const R = 14; const T = 14; const B = 30;
  const values = data.map((d) => d[valueKey]);
  const rawMax = Math.max(1, ...values);
  const step = 10 ** Math.floor(Math.log10(rawMax)) * (rawMax / 10 ** Math.floor(Math.log10(rawMax)) > 5 ? 2 : rawMax / 10 ** Math.floor(Math.log10(rawMax)) > 2 ? 1 : 0.5);
  const max = Math.ceil(rawMax / step) * step;
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, data.length - 1);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[valueKey]).toFixed(1)}`).join(' ');
  const area = `${line} L${x(data.length - 1)} ${H - B} L${x(0)} ${H - B} Z`;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const h = hover != null ? data[hover] : null;

  return (
    <div className="achart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${unit} per day`} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="dash-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#408dfb" stopOpacity="0.28" /><stop offset="1" stopColor="#408dfb" stopOpacity="0.02" /></linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="achart__grid" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="achart__tick">{format(t)}</text>
          </g>
        ))}
        <path d={area} fill="url(#dash-area)" />
        <path d={line} className="achart__line" />
        {data.map((d, i) => (
          <g key={d.date}>
            {(i % 2 === 0 || i === data.length - 1) && <text x={x(i)} y={H - 9} textAnchor="middle" className="achart__tick">{dayMonth(d.date)}</text>}
            <rect x={x(i) - (W - L - R) / data.length / 2} y={T} width={(W - L - R) / data.length} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
          </g>
        ))}
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="achart__cursor" />
            <circle cx={x(hover)} cy={y(h[valueKey])} r="5" className="achart__dot" />
          </g>
        )}
      </svg>
      {h && (
        <div className="achart__tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <b>{dayMonth(h.date)}</b>
          <span>{format(h[valueKey])} {unit}</span>
        </div>
      )}
    </div>
  );
}

function Donut({ rows }) {
  const total = rows.reduce((s, r) => s + r.kg, 0);
  const R = 52; const C = 2 * Math.PI * R;
  let acc = 0;
  if (!total) return <p className="dash__empty">No bills this month.</p>;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label="Net weight by bill type">
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--color-neutral-soft)" strokeWidth="18" />
        {rows.map((r, i) => {
          const len = (r.kg / total) * C;
          const el = <circle key={r.name} cx="70" cy="70" r={R} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
          acc += len;
          return el;
        })}
        <text x="70" y="66" textAnchor="middle" className="donut__big">{tons(total)}</text>
        <text x="70" y="83" textAnchor="middle" className="donut__small">tonnes</text>
      </svg>
      <ul className="donut__legend">
        {rows.map((r, i) => (
          <li key={r.name}><i style={{ background: SERIES[i % SERIES.length] }} /><span>{r.name}</span><b>{Math.round((r.kg / total) * 100)}%</b></li>
        ))}
      </ul>
    </div>
  );
}

function Locations({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.kg));
  if (!rows.length) return <p className="dash__empty">No bills this month.</p>;
  return (
    <ul className="loc">
      {rows.map((r, i) => (
        <li key={r.name}>
          <span className="loc__rank">{i + 1}</span>
          <div className="loc__body">
            <div className="loc__top"><span>{r.name}</span><b>{tons(r.kg)} t</b></div>
            <div className="loc__track"><span style={{ width: `${(r.kg / max) * 100}%` }} /></div>
          </div>
          <small>{fmt(r.bills)} bills</small>
        </li>
      ))}
    </ul>
  );
}

const statusTone = (s = '') => (/paid|done|complete|closed/i.test(s) ? 'ok' : /pend|open|draft/i.test(s) ? 'warn' : 'muted');

export default function DashboardPage() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [metric, setMetric] = useState('kg');

  useEffect(() => {
    dashboardService.get().then(setD).catch((e) => setError(e?.response?.data?.message || 'Could not load the dashboard.'));
  }, []);

  const monthName = useMemo(() => (d ? new Date(`${d.asOf}T00:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' }) : ''), [d]);

  if (error) return <div className="dash"><Alert tone="danger">{error}</Alert></div>;
  if (!d) return <div className="dash"><Loader /></div>;

  const first = (user?.name || '').split(' ')[0];
  const tl = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="dash">
      <header className="dash__head">
        <div>
          <h1>{greeting()}{first ? `, ${first}` : ''}</h1>
          <p>{tl(d.asOf)} · operations overview</p>
        </div>
        <div className="dash__actions">
          <Link to="/wms" className="btn-soft"><Scale size={16} aria-hidden="true" />Weighment</Link>
          <Link to="/wms-trans/reports/summary" className="btn-solid">Reports<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      <section className="dash__kpis" aria-label="Key figures">
        <Kpi icon={Scale} tone="blue" label="Net weight · this month" value={tons(d.month.kg)} unit="t">
          <Delta cur={d.month.kg} prev={d.prevMonth.kg} days={d.prevMonth.days} />
        </Kpi>
        <Kpi icon={FileText} tone="green" label="Bills · this month" value={fmt(d.month.bills)}>
          <Delta cur={d.month.bills} prev={d.prevMonth.bills} days={d.prevMonth.days} />
        </Kpi>
        <Kpi icon={FileText} tone="violet" label="Today" value={fmt(d.today.bills)} unit="bills">
          <span className="kpi__note">{tons(d.today.kg)} t net weight</span>
        </Kpi>
        {/* A van card reading Rs 0 over "0 sheets" tells nobody anything; it earns
            its place on the row only once vans have actually run. */}
        {d.van.profit !== null && (d.van.submittedSheets > 0 || d.van.openOrders > 0) && (
          <Kpi icon={IndianRupee} tone={d.van.profit < 0 ? 'red' : 'amber'} label="Van profit · this month" value={`₹${fmt(d.van.profit)}`}>
            <span className="kpi__note">{fmt(d.van.submittedSheets)} sheets · {fmt(d.van.kgs / 1000, 1)} t</span>
          </Kpi>
        )}
      </section>

      <section className="dash__strip" aria-label="Quick counts">
        <div><Truck size={16} aria-hidden="true" /><span>Open van orders</span><b>{fmt(d.van.openOrders)}</b></div>
        <div><FileText size={16} aria-hidden="true" /><span>Van sheets in draft</span><b>{fmt(d.van.draftSheets)}</b></div>
        <div><Users size={16} aria-hidden="true" /><span>Active vendors</span><b>{fmt(d.partners.vendors)}</b></div>
        <div><Users size={16} aria-hidden="true" /><span>Active customers</span><b>{fmt(d.partners.customers)}</b></div>
      </section>

      {(() => {
        const bad = d.weightMismatches || [];
        return bad.length > 0 ? (
          <section className="dash__check is-bad" aria-label="Weight check" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div><b>{bad.length} bill{bad.length === 1 ? '' : 's'} where gross &minus; tare does not match the material weights</b>
              <ul>{bad.map((b) => <li key={b.billNo}>{b.billNo}: net {fmt(b.netWeight)} kg, materials {fmt(b.itemsTotal)} kg ({b.difference > 0 ? '+' : ''}{fmt(b.difference)} kg)</li>)}</ul></div>
          </section>
        ) : (
          <section className="dash__check is-ok" aria-label="Weight check"><CheckCircle2 size={18} aria-hidden="true" /><div><b>Weight check passed</b> &middot; every bill's net weight matches its material weights.</div></section>
        );
      })()}

      <div className="dash__grid">
        <section className="panel panel--wide">
          <div className="panel__head">
            <div><h2>{metric === 'kg' ? 'Net weight' : 'Bills'} · last 14 days</h2><p>{metric === 'kg' ? 'Tonnes received and dispatched per day' : 'Number of bills raised per day'}</p></div>
            <div className="seg" role="tablist">
              <button type="button" role="tab" aria-selected={metric === 'kg'} className={metric === 'kg' ? 'is-on' : ''} onClick={() => setMetric('kg')}>Weight</button>
              <button type="button" role="tab" aria-selected={metric === 'bills'} className={metric === 'bills' ? 'is-on' : ''} onClick={() => setMetric('bills')}>Bills</button>
            </div>
          </div>
          {metric === 'kg'
            ? <AreaChart data={d.trend} valueKey="kg" format={(v) => `${fmt(v / 1000, 0)}t`} unit="kg" />
            : <AreaChart data={d.trend} valueKey="bills" format={(v) => fmt(v)} unit="bills" />}
        </section>

        <section className="panel">
          <div className="panel__head"><div><h2>By bill type</h2><p>{monthName}</p></div></div>
          <Donut rows={d.byType} />
        </section>

        <section className="panel">
          <div className="panel__head"><div><h2>Top locations</h2><p>Net weight, {monthName}</p></div></div>
          <Locations rows={d.byLocation} />
        </section>

        <section className="panel panel--wide">
          <div className="panel__head">
            <div><h2>Recent bills</h2><p>Latest {d.recent.length} across all locations</p></div>
            <Link to="/wms-trans/reports/detail" className="panel__link">View all<ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <div className="dash__table-wrap">
            <table className="dtable">
              <thead><tr><th>Bill no</th><th>Type / location</th><th>Party</th><th className="r">Net (kg)</th><th>Status</th></tr></thead>
              <tbody>
                {d.recent.map((r) => (
                  <tr key={r.billNo}>
                    <td><b>{r.billNo}</b><small>{dmy(r.billDate)} · {r.vehicleNo}</small></td>
                    <td><b>{r.pType}</b><small>{r.location}</small></td><td className="ell" title={r.partyName}>{r.partyName}</td>
                    <td className="r">{fmt(r.netWeight, 2)}</td>
                    <td><span className={`pill pill--${statusTone(r.status)}`}>{r.status || '—'}</span></td>
                  </tr>
                ))}
                {d.recent.length === 0 && <tr><td colSpan={5} className="dash__empty">No bills yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
