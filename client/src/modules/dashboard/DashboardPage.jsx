/** Dashboard: operations overview of WMS bills and Van purchases. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, FileText, IndianRupee, Info, RefreshCw, Scale, Truck, Users } from 'lucide-react';
import { Alert } from '../../components/ui-kit';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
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

/**
 * Area chart with gridlines, axis labels and a hover read-out.
 *
 * Thin data is the normal case on a quiet week, not an error: with no days there is
 * nothing to draw, and with one day a line has no direction, so that day is drawn as
 * a single marked point instead of a path that collapses to zero width.
 */
function AreaChart({ data, valueKey, format, unit, caption }) {
  const [hover, setHover] = useState(null);
  const W = 720; const H = 260; const L = 52; const R = 16; const T = 16; const B = 34;
  if (!data.length) return <p className="dash__empty">Nothing weighed in the last 14 days.</p>;
  const values = data.map((d) => d[valueKey]);
  const rawMax = Math.max(1, ...values);
  const step = 10 ** Math.floor(Math.log10(rawMax)) * (rawMax / 10 ** Math.floor(Math.log10(rawMax)) > 5 ? 2 : rawMax / 10 ** Math.floor(Math.log10(rawMax)) > 2 ? 1 : 0.5);
  const max = Math.ceil(rawMax / step) * step;
  // one point sits in the middle rather than hard against the left edge
  const x = (i) => (data.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (data.length - 1));
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[valueKey]).toFixed(1)}`).join(' ');
  const area = data.length > 1 ? `${line} L${x(data.length - 1)} ${H - B} L${x(0)} ${H - B} Z` : '';
  // a long range would print its dates on top of each other, so only every nth is drawn
  const every = Math.ceil(data.length / 8);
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
        {area && <path d={area} fill="url(#dash-area)" />}
        {data.length > 1 && <path d={line} className="achart__line" />}
        {/* where the line ends is the figure people look for first, so it is marked */}
        <circle cx={x(data.length - 1)} cy={y(values[values.length - 1])} r="4" className="achart__last" />
        <text x={6} y={T + 4} className="achart__axis">{unit}</text>
        {data.map((d, i) => (
          <g key={d.date}>
            {(i % every === 0 || i === data.length - 1) && <text x={x(i)} y={H - 9} textAnchor="middle" className="achart__tick">{dayMonth(d.date)}</text>}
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
        <div className="achart__tip" style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}>
          <b>{dayMonth(h.date)}</b>
          <span>{format(h[valueKey])} {unit}</span>
        </div>
      )}
      {caption && <p className="achart__caption">{caption}</p>}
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
          <li key={r.name}>
            <i style={{ background: SERIES[i % SERIES.length] }} />
            <span>{r.name}<small>{tons(r.kg)} t · {fmt(r.bills)} bills</small></span>
            <b>{Math.round((r.kg / total) * 100)}%</b>
          </li>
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

/** The page's own shape, drawn while the figures are on their way. */
function Skeleton() {
  return (
    <div className="dash dash--skel" aria-busy="true" aria-label="Loading the dashboard">
      <div className="sk sk--head" />
      <div className="dash__kpis">{[0, 1, 2].map((i) => <div key={i} className="sk sk--kpi" />)}</div>
      <div className="sk sk--strip" />
      <div className="dash__grid">
        <div className="sk sk--wide" /><div className="sk sk--panel" /><div className="sk sk--panel" /><div className="sk sk--wide" />
      </div>
    </div>
  );
}

const statusTone = (s = '') => (/paid|done|complete|closed/i.test(s) ? 'ok' : /pend|open|draft/i.test(s) ? 'warn' : 'muted');

const REFRESH_MS = 120_000; // the figures move with the weighbridge, so they are re-read

export default function DashboardPage() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(null);
  const [metric, setMetric] = useState('kg');
  const live = useRef(null);

  /**
   * One call at a time: a new one cancels the one before it, so a slow answer can
   * never land after a newer one and put stale figures back on the page. The figures
   * already on screen stay there while a refresh runs — a dashboard that empties
   * itself every two minutes is harder to read than one that quietly updates.
   */
  const load = useCallback(async () => {
    live.current?.abort();
    const ctl = new AbortController();
    live.current = ctl;
    setBusy(true);
    try {
      const next = await dashboardService.get(ctl.signal);
      if (ctl.signal.aborted) return;
      setD(next); setError(''); setAt(new Date());
    } catch (e) {
      if (ctl.signal.aborted || e?.code === 'ERR_CANCELED' || e?.name === 'CanceledError') return;
      setError(getErrorMessage(e, 'Could not load the dashboard.'));
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    // leaving the page drops the call with it, so nothing is set on a gone component
    return () => { clearInterval(t); live.current?.abort(); };
  }, [load]);

  const monthName = useMemo(() => (d ? new Date(`${d.asOf}T00:00:00`).toLocaleString('en-IN', { month: 'long', year: 'numeric' }) : ''), [d]);

  // an error with nothing to fall back on is the whole page; an error while figures
  // are already up is a banner over them, because stale figures still beat none
  if (error && !d) {
    return (
      <div className="dash">
        <Alert tone="danger">{error}</Alert>
        <button type="button" className="btn-solid dash__retry" onClick={load} disabled={busy}>
          <RefreshCw size={16} aria-hidden="true" />{busy ? 'Trying…' : 'Try again'}
        </button>
      </div>
    );
  }
  if (!d) return <Skeleton />;

  const first = (user?.name || '').split(' ')[0];
  const tl = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="dash">
      <header className="dash__head">
        <div>
          <h1>{greeting()}{first ? `, ${first}` : ''}</h1>
          <p>{tl(d.asOf)} · operations overview{at && <span className="dash__at"> · read at {at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>}</p>
        </div>
        <div className="dash__actions">
          <button type="button" className="btn-soft" onClick={load} disabled={busy}
            title={at ? `Last read at ${at.toLocaleTimeString('en-IN')}` : 'Read the figures again'}>
            <RefreshCw size={16} aria-hidden="true" className={busy ? 'is-spin' : ''} />
            {busy ? 'Reading…' : 'Refresh'}
          </button>
          <Link to="/wms" className="btn-soft"><Scale size={16} aria-hidden="true" />Weighment</Link>
          <Link to="/wms-trans/reports/summary" className="btn-solid">Reports<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      {error && (
        <Alert tone="warning">{error} The figures below are from {at ? at.toLocaleTimeString('en-IN') : 'an earlier read'}.</Alert>
      )}

      {/* what the server could not give us, said plainly rather than drawn as zero */}
      {d.warnings.length > 0 && (
        <section className="dash__check is-warn" aria-label="Data check">
          <Info size={18} aria-hidden="true" />
          <div><b>Some figures could not be read</b>
            <ul>{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
        </section>
      )}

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
              <p className="dash__check-sub">Checked against this month&rsquo;s {fmt(d.month.bills)} bills. Correct each one in Weighment Entry.</p>
              <ul>{bad.map((b) => <li key={b.billNo}>{b.billNo}: net {fmt(b.netWeight)} kg, materials {fmt(b.itemsTotal)} kg ({b.difference > 0 ? '+' : ''}{fmt(b.difference)} kg)</li>)}</ul></div>
          </section>
        ) : (
          <section className="dash__check is-ok" aria-label="Weight check"><CheckCircle2 size={18} aria-hidden="true" /><div><b>Weight check passed</b> &middot; all {fmt(d.month.bills)} bills this month have a net weight that matches their material weights.</div></section>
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
            ? <AreaChart data={d.trend} valueKey="kg" format={(v) => `${fmt(v / 1000, 0)}t`} unit="tonnes"
                caption={`Highest day ${tons(Math.max(0, ...d.trend.map((t) => t.kg)))} t · ${fmt(d.trend.reduce((a, t) => a + t.kg, 0) / 1000, 1)} t over ${d.trend.length} days`} />
            : <AreaChart data={d.trend} valueKey="bills" format={(v) => fmt(v)} unit="bills"
                caption={`Busiest day ${fmt(Math.max(0, ...d.trend.map((t) => t.bills)))} bills · ${fmt(d.trend.reduce((a, t) => a + t.bills, 0))} over ${d.trend.length} days`} />}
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
