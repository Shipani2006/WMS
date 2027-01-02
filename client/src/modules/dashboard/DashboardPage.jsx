/** Dashboard: the material flow. What was purchased, what was sold, and what is in the godowns. */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowDownToLine, ArrowRight, ArrowUpFromLine, ArrowUpRight, Boxes, FileText, Scale } from 'lucide-react';
import { Alert, Loader } from '../../components/ui-kit';
import { getErrorMessage } from '../../services/api';
import { dashboardService } from './dashboardService';
import './DashboardPage.css';

const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
const tons = (kg) => fmt(kg / 1000, 1);
const monthLabel = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const dayMonth = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const SERIES = [{ key: 'purchaseKg', name: 'Purchase', color: '#1f5fbf' }, { key: 'salesKg', name: 'Sales', color: '#9db8e3' }];

/** Change against the same number of days just before. */
function Delta({ cur, prev, days }) {
  // a % change is only meaningful when the earlier period has a real run of days to compare with
  if (!prev || days < 7) return null;
  const pct = ((cur - prev) / prev) * 100;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`delta delta--${up ? 'up' : 'down'}`} title="Against the same number of days before">
      <Icon size={13} aria-hidden="true" />{Math.abs(pct).toFixed(0)}%
    </span>
  );
}

function Kpi({ icon: Icon, tone, label, value, unit, note, children }) {
  return (
    <article className={`kpi kpi--${tone}`}>
      <div className="kpi__top"><span className="kpi__label">{label}</span><span className="kpi__icon"><Icon size={18} aria-hidden="true" /></span></div>
      <div className="kpi__value">{value}<small>{unit}</small>{children}</div>
      <span className="kpi__note">{note}</span>
    </article>
  );
}

const SHADES = ['#1f5fbf', '#0d9488', '#d97706', '#7c3aed', '#db2777', '#94a3b8'];

/** Stock by material: the five biggest and everything else. */
function StockDonut({ rows, total }) {
  const rest = total - rows.reduce((s, r) => s + r.kg, 0);
  const parts = [...rows, ...(rest > 1 ? [{ name: 'Other materials', kg: rest }] : [])].filter((r) => r.kg > 0);
  const sum = parts.reduce((s, r) => s + r.kg, 0);
  if (!sum) return <p className="dash__empty">No stock.</p>;
  const R = 52; const C = 2 * Math.PI * R;
  let done = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label="Stock by material">
        {parts.map((r, i) => {
          const len = (r.kg / sum) * C;
          const arc = <circle key={r.name} cx="70" cy="70" r={R} fill="none" stroke={SHADES[i % SHADES.length]} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-done} transform="rotate(-90 70 70)" />;
          done += len;
          return arc;
        })}
        <text x="70" y="69" textAnchor="middle" className="donut__big">{tons(total)}</text>
        <text x="70" y="84" textAnchor="middle" className="donut__small">tonnes</text>
      </svg>
      <ul>
        {parts.map((r, i) => (
          <li key={r.name}><i style={{ background: SHADES[i % SHADES.length] }} /><span title={r.name}>{r.name}</span><b>{Math.round((r.kg / sum) * 100)}%</b></li>
        ))}
      </ul>
    </div>
  );
}

const MEASURES = [...SERIES, { key: 'stockKg', name: 'Stock', color: '#d97706' }];

/** Purchase, sales and stock of each location, as bars on one scale. */
function LocationBars({ rows }) {
  const max = Math.max(1, ...rows.flatMap((r) => MEASURES.map((m) => r[m.key])));
  if (!rows.length) return <p className="dash__empty">Nothing in this period.</p>;
  return (
    <ul className="places">
      {rows.map((r) => (
        <li key={r.name}>
          <span className="places__name">{r.name}</span>
          <div className="places__bars">
            {MEASURES.map((m) => (
              <div key={m.key} title={`${m.name}: ${tons(r[m.key])} t`}>
                <i style={{ width: `${Math.max(0, (r[m.key] / max) * 82)}%`, background: m.color }} />
                <small>{tons(r[m.key])}</small>
              </div>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The five biggest, each with a bar against the first. */
function TopList({ title, note, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.kg));
  return (
    <section className="panel">
      <div className="panel__head"><h2>{title}</h2><span className="panel__note">{note}</span></div>
      {rows.length === 0 ? <p className="dash__empty">Nothing yet.</p> : (
        <ol className="top">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="top__row"><span title={r.name}>{r.name}</span><b>{tons(r.kg)} t</b></div>
              <div className="top__track"><i style={{ width: `${Math.max(0, (r.kg / max) * 100)}%` }} /></div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Purchase and Sales bars per day on one scale, with a hover read-out. */
function FlowChart({ data, byMonth }) {
  const label = byMonth ? monthLabel : dayMonth;
  // about ten axis labels, whatever the period
  const every = Math.max(1, Math.ceil(data.length / 7));
  const [hover, setHover] = useState(null);
  const W = 640; const H = 330; const L = 46; const R = 8; const T = 8; const B = 26;
  const rawMax = Math.max(1000, ...data.flatMap((d) => SERIES.map((s) => d[s.key])));
  const unit = 10 ** Math.floor(Math.log10(rawMax));
  const step = unit * (rawMax / unit > 5 ? 2 : rawMax / unit > 2 ? 1 : 0.5);
  const max = Math.ceil(rawMax / step) * step;
  const slot = (W - L - R) / data.length;
  const bar = Math.min(34, slot * 0.34);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const h = hover != null ? data[hover] : null;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Purchase and sales weight over the period" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="chart__grid" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="chart__tick">{`${fmt(t / 1000, 1)} t`}</text>
          </g>
        ))}
        {data.map((d, i) => (
          <g key={d.date} onMouseEnter={() => setHover(i)}>
            <rect x={L + i * slot} y={T} width={slot} height={H - T - B} className={hover === i ? 'chart__slot is-on' : 'chart__slot'} />
            {SERIES.map((s, n) => <rect key={s.key} x={L + i * slot + slot / 2 + (n - 1) * bar} y={y(d[s.key])} width={bar} height={H - B - y(d[s.key])} fill={s.color} />)}
            {(data.length - 1 - i) % every === 0 && <text x={L + i * slot + slot / 2} y={H - 8} textAnchor="middle" className="chart__tick">{label(d.date)}</text>}
          </g>
        ))}
      </svg>
      {h && (
        <div className="chart__tip" style={{ left: `${Math.min(92, Math.max(8, ((L + (hover + 0.5) * slot) / W) * 100))}%` }}>
          <b>{label(h.date)}</b>
          {SERIES.map((s) => <span key={s.key}>{s.name}: {fmt(h[s.key])} kg</span>)}
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [locations, setLocations] = useState([]);
  const [filter, setFilter] = useState({ from: '', to: '', locationId: '' });

  useEffect(() => { dashboardService.locations().then(setLocations).catch(() => {}); }, []);

  useEffect(() => {
    let current = true; // a slower, older answer must not replace a newer one
    setBusy(true); setError('');
    dashboardService.get(Object.fromEntries(Object.entries(filter).filter(([, v]) => v)))
      .then((data) => { if (current) setD(data); })
      .catch((e) => { if (current) setError(getErrorMessage(e, 'Could not load the dashboard.')); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [filter]);

  if (!d) return <div className="dash">{error ? <Alert tone="danger">{error}</Alert> : <Loader />}</div>;

  const set = (key) => (e) => setFilter((f) => ({ ...f, [key]: e.target.value }));
  const bad = d.weightMismatches || [];
  const range = `${dmy(d.from)} to ${dmy(d.to)}`;
  const stock = d.stock.looseKg + d.stock.baleKg;
  const byMonth = d.trend.length > 1 && d.trend.every((t) => t.date.endsWith('-01'));
  const changed = filter.from || filter.to || filter.locationId;

  return (
    <div className="dash" aria-busy={busy}>
      <header className="dash__head">
        <div>
          <h1>Dashboard</h1>
          <p>{range}</p>
        </div>
        <div className="dash__actions">
          <Link to="/wms" className="dash__btn"><Scale size={16} aria-hidden="true" />Weighment</Link>
          <Link to="/wms-trans/reports/summary" className="dash__btn dash__btn--primary">Reports<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      <form className="dash__filter" aria-label="Filter" onSubmit={(e) => e.preventDefault()}>
        <label>From<input type="date" value={filter.from || d.from} max={filter.to || d.to} onChange={set('from')} /></label>
        <label>To<input type="date" value={filter.to || d.to} min={filter.from || d.from} onChange={set('to')} /></label>
        <label>Location
          <select value={filter.locationId} onChange={set('locationId')}>
            <option value="">All locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {changed && <button type="button" className="dash__btn" onClick={() => setFilter({ from: '', to: '', locationId: '' })}>Reset</button>}
        {busy && <span className="panel__note">Loading…</span>}
      </form>

      {error && <Alert tone="danger">{error}</Alert>}

      {/* shown only when something needs attention */}
      {bad.length > 0 && (
        <section className="dash__alert" aria-label="Weight check" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div><b>{bad.length} bill{bad.length === 1 ? '' : 's'} where gross &minus; tare does not match the material weights</b>
            <ul>{bad.map((b) => <li key={b.billNo}>{b.billNo}: net {fmt(b.netWeight)} kg, materials {fmt(b.itemsTotal)} kg ({b.difference > 0 ? '+' : ''}{fmt(b.difference)} kg)</li>)}</ul></div>
        </section>
      )}

      <section className="dash__kpis" aria-label="Key figures">
        <Kpi icon={ArrowDownToLine} tone="blue" label="Purchased" value={tons(d.period.purchase.kg)} unit="t" note={`${fmt(d.period.purchase.bills)} bills`}>
          <Delta cur={d.period.purchase.kg} prev={d.previous.purchase.kg} days={d.previous.days} />
        </Kpi>
        <Kpi icon={ArrowUpFromLine} tone="green" label="Sold" value={tons(d.period.sales.kg)} unit="t" note={`${fmt(d.period.sales.bills)} bills`}>
          <Delta cur={d.period.sales.kg} prev={d.previous.sales.kg} days={d.previous.days} />
        </Kpi>
        <Kpi icon={Boxes} tone="violet" label="Stock in hand" value={tons(stock)} unit="t" note={`Loose ${tons(d.stock.looseKg)} t · Bales ${tons(d.stock.baleKg)} t`} />
        <Kpi icon={FileText} tone="amber" label="Total bills" value={fmt(d.period.purchase.bills + d.period.sales.bills)} unit="" note="Purchase and sales" />
      </section>

      <div className="dash__split">
        <section className="panel">
          <div className="panel__head">
            <h2>Purchase and sales</h2>
            <ul className="legend">{SERIES.map((s) => <li key={s.key}><i style={{ background: s.color }} />{s.name}</li>)}</ul>
          </div>
          <FlowChart data={d.trend} byMonth={byMonth} />
        </section>
        <section className="panel">
          <div className="panel__head"><h2>Stock by material</h2><span className="panel__note">As on {dmy(d.to)}</span></div>
          <StockDonut rows={d.topStock} total={stock} />
        </section>
      </div>

      <section className="panel">
        <div className="panel__head">
          <h2>Locations (tonnes)</h2>
          <ul className="legend">{MEASURES.map((m) => <li key={m.key}><i style={{ background: m.color }} />{m.name}</li>)}</ul>
        </div>
        <LocationBars rows={d.byLocation} />
      </section>

      <div className="dash__two">
        <TopList title="Top suppliers" note={range} rows={d.topSuppliers} />
        <TopList title="Top customers" note={range} rows={d.topCustomers} />
      </div>
    </div>
  );
}
