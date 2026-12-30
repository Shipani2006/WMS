import { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import { fmtDate, today } from './format';
import MultiSelect from './MultiSelect';
import TableReportActions from '../../../components/report-actions/TableReportActions';
import '../../wms/wms.css';

const COMPANY = 'CLARITAS RECYCLERS PRIVATE LIMITED';
const kg = (n) => Number(n || 0).toFixed(2);
const sel = (e) => [...e.target.selectedOptions].map((o) => o.value);

/** Filters shared by both reports. Nothing selected in a list means "All". */
function Filters({ asOf, setAsOf, children, onView, onClear, busy }) {
  return (
    <form className="wbc__panel wsx__filters" onSubmit={(e) => { e.preventDefault(); onView(); }}>
      <div className="wsx__field"><label htmlFor="st-date">As Of Date</label><input id="st-date" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} required /></div>
      {children}
      <div className="wbc__btns">
        <button type="submit" className="wbc__btn wbc__btn--blue" disabled={busy}>View</button>
        <button type="button" className="wbc__btn wbc__btn--ghost" onClick={onClear}>Clear</button>
      </div>
    </form>
  );
}

function ReportHead({ title, asOf }) {
  return (
    <div className="wsx__rephead">
      <div className="wsx__title">{COMPANY}</div>
      <div className="wsx__title">{title}</div>
      <div>As Of Date: {fmtDate(asOf)}</div>
    </div>
  );
}

export function LooseItemsReport() {
  const [opts, setOpts] = useState({ locations: [], groups: [], items: [] });
  const [asOf, setAsOf] = useState(today());
  const [locs, setLocs] = useState([]);
  const [groups, setGroups] = useState([]);
  const [mats, setMats] = useState([]);
  const [rows, setRows] = useState(null);
  const [shownDate, setShownDate] = useState(asOf);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [errs, setErrs] = useState({});
  const box = useRef(null);

  useEffect(() => { wmsService.stockOptions().then(setOpts).catch(() => setMsg({ type: 'error', text: 'Could not load the lists.' })); }, []);

  // Materials follow the chosen groups, as in the old screen.
  const materials = useMemo(() => {
    if (groups.length === 0) return [];
    const g = new Set(groups.map(Number));
    return opts.items.filter((i) => g.has(i.groupId));
  }, [opts.items, groups]);

  const view = async () => {
    setMsg(null);
    const e = {};
    if (!locs.length) e.loc = 'Please Select Location';
    if (!groups.length) e.grp = 'Please Select Group Name';
    else if (!mats.length) e.mat = 'Please Select Material Name';
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const allOf = (sel, list) => (sel.length === list.length ? '' : sel.join(','));
      const data = await wmsService.stockLoose({ asOf, locationIds: allOf(locs, opts.locations), groupIds: allOf(groups, opts.groups), itemIds: allOf(mats, materials) });
      setRows(data);
      setShownDate(asOf);
    } catch (e) {
      setMsg({ type: 'error', text: getErrorMessage(e, 'Could not load the report.') });
    } finally {
      setBusy(false);
    }
  };
  const clear = () => { setLocs([]); setGroups([]); setMats([]); setRows(null); setMsg(null); setErrs({}); };

  // Location -> group -> items, like the old report: merged Location/Group cells, SUB TOTAL after each group, TOTAL at the end.
  const { body, total } = useMemo(() => {
    const out = [];
    if (!rows) return { body: out, total: 0 };
    const byLoc = [];
    rows.forEach((r) => {
      let l = byLoc[byLoc.length - 1];
      if (!l || l.name !== r.location) { l = { name: r.location, groups: [] }; byLoc.push(l); }
      let g = l.groups[l.groups.length - 1];
      if (!g || g.name !== r.materialGroup) { g = { name: r.materialGroup, items: [] }; l.groups.push(g); }
      g.items.push(r);
    });
    let all = 0;
    byLoc.forEach((l) => {
      const span = l.groups.reduce((n, g) => n + g.items.length + 1, 0);
      l.groups.forEach((g, gi) => {
        const sub = g.items.reduce((n, i) => n + Number(i.weight), 0);
        all += sub;
        g.items.forEach((it, ii) => out.push({ type: 'row', loc: gi === 0 && ii === 0 ? { name: l.name, span } : null, grp: ii === 0 ? { name: g.name, span: g.items.length + 1 } : null, name: it.materialName, weight: it.weight }));
        out.push({ type: 'sub', weight: sub });
      });
    });
    return { body: out, total: all };
  }, [rows]);

  return (
    <div className="wbc">
      <PageHeader title="Loose Items Report" subtitle="Loose stock available for sale, by location, group and material" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <Filters asOf={asOf} setAsOf={setAsOf} onView={view} onClear={clear} busy={busy}>
        <MultiSelect id="st-loc" label="Location" options={opts.locations.map((l) => ({ value: String(l.id), label: l.name }))} value={locs} onChange={setLocs} error={errs.loc} />
        <MultiSelect id="st-grp" label="Group Name" options={opts.groups.map((g) => ({ value: String(g.id), label: g.name }))} value={groups} onChange={(v) => { setGroups(v); setMats([]); }} error={errs.grp} />
        <MultiSelect id="st-mat" label="Material Name" options={materials.map((i) => ({ value: String(i.id), label: i.name }))} value={mats} onChange={setMats} error={errs.mat} />
      </Filters>

      {rows && (
        <div className="wbc__panel" ref={box}>
          <TableReportActions box={box} title="Stock Available For Sale (LOOSE ITEMS)" dates={{ asOf: shownDate }} />
          <ReportHead title="STOCK AVAILABLE FOR SALE (LOOSE ITEMS)" asOf={shownDate} />
          <div className="wbc__tablewrap wsx__wrap">
            <table className="wbc__table">
              <thead><tr><th>Location</th><th>Material Group</th><th>Material Name</th><th style={{ textAlign: 'right' }}>Loose Item Weight</th></tr></thead>
              <tbody>
                {body.map((r, i) => (r.type === 'sub'
                  ? <tr key={i} className="wsx__sub"><td style={{ textAlign: 'center' }}>SUB TOTAL</td><td style={{ textAlign: 'right' }}>{kg(r.weight)}</td></tr>
                  : (
                    <tr key={i}>
                      {r.loc && <td rowSpan={r.loc.span} className="wsx__merged">{r.loc.name}</td>}
                      {r.grp && <td rowSpan={r.grp.span} className="wsx__merged wsx__center">{r.grp.name}</td>}
                      <td>{r.name}</td><td style={{ textAlign: 'right' }}>{kg(r.weight)}</td>
                    </tr>
                  )))}
                {rows.length === 0 && <tr><td colSpan={4} className="wbc__empty">No stock for the selection.</td></tr>}
                {rows.length > 0 && <tr className="wsx__sub"><td colSpan={3} style={{ textAlign: 'center' }}>TOTAL</td><td style={{ textAlign: 'right' }}>{kg(total)}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function BaleItemsReport() {
  const [opts, setOpts] = useState({ locations: [], baleMaterials: [] });
  const [asOf, setAsOf] = useState(today());
  const [locs, setLocs] = useState([]);
  const [mats, setMats] = useState([]);
  const [rows, setRows] = useState(null);
  const [shownDate, setShownDate] = useState(asOf);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [errs, setErrs] = useState({});
  const box = useRef(null);

  useEffect(() => { wmsService.stockOptions().then(setOpts).catch(() => setMsg({ type: 'error', text: 'Could not load the lists.' })); }, []);

  const view = async () => {
    setMsg(null);
    const e = {};
    if (!locs.length) e.loc = 'Please Select Location';
    if (!mats.length) e.mat = 'Please Select Bale Material Name';
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const allOf = (sel, list) => (sel.length === list.length ? '' : sel.join(','));
      const data = await wmsService.stockBale({ asOf, locationIds: allOf(locs, opts.locations), materials: mats.length === opts.baleMaterials.length ? '' : mats.join('|') });
      setRows(data);
      setShownDate(asOf);
    } catch (e) {
      setMsg({ type: 'error', text: getErrorMessage(e, 'Could not load the report.') });
    } finally {
      setBusy(false);
    }
  };
  const clear = () => { setLocs([]); setMats([]); setRows(null); setMsg(null); setErrs({}); };

  // Location (merged cell) -> materials, SubTotal after each location, Total at the end.
  const { body, total } = useMemo(() => {
    const out = [];
    if (!rows) return { body: out, total: { c: 0, w: 0 } };
    const locs = [];
    rows.forEach((r) => { let l = locs[locs.length - 1]; if (!l || l.name !== r.location) { l = { name: r.location, items: [] }; locs.push(l); } l.items.push(r); });
    const t = { c: 0, w: 0 };
    locs.forEach((l) => {
      const c = l.items.reduce((n, i) => n + Number(i.baleCount), 0);
      const w = l.items.reduce((n, i) => n + Number(i.baleWeight), 0);
      t.c += c; t.w = Math.round((t.w + w) * 100) / 100;
      l.items.forEach((it, ii) => out.push({ type: 'row', loc: ii === 0 ? { name: l.name, span: l.items.length + 1 } : null, name: it.materialName, count: it.baleCount, weight: it.baleWeight }));
      out.push({ type: 'sub', count: c, weight: Math.round(w * 100) / 100 });
    });
    return { body: out, total: t };
  }, [rows]);

  return (
    <div className="wbc">
      <PageHeader title="Bale Items Report" subtitle="Baled stock available for sale, by location and material" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <Filters asOf={asOf} setAsOf={setAsOf} onView={view} onClear={clear} busy={busy}>
        <MultiSelect id="bt-loc" label="Location" options={opts.locations.map((l) => ({ value: String(l.id), label: l.name }))} value={locs} onChange={setLocs} error={errs.loc} />
        <MultiSelect id="bt-mat" label="Bale Material Name" options={opts.baleMaterials.map((m) => ({ value: m, label: m }))} value={mats} onChange={setMats} error={errs.mat} />
      </Filters>

      {rows && (
        <div className="wbc__panel" ref={box}>
          <TableReportActions box={box} title="Stock Available For Sale (BALE ITEMS)" dates={{ asOf: shownDate }} />
          <ReportHead title="STOCK AVAILABLE FOR SALE (BALE ITEMS)" asOf={shownDate} />
          <div className="wbc__tablewrap wsx__wrap">
            <table className="wbc__table">
              <thead><tr><th>Location</th><th>Material Name</th><th style={{ textAlign: 'right' }}>Bale Count</th><th style={{ textAlign: 'right' }}>Bale Weight</th></tr></thead>
              <tbody>
                {body.map((r, i) => (r.type === 'sub'
                  ? <tr key={i} className="wsx__sub"><td style={{ textAlign: 'center' }}>SubTotal</td><td style={{ textAlign: 'right' }}>{r.count}</td><td style={{ textAlign: 'right' }}>{r.weight}</td></tr>
                  : (
                    <tr key={i}>
                      {r.loc && <td rowSpan={r.loc.span} className="wsx__merged">{r.loc.name}</td>}
                      <td>{r.name}</td><td style={{ textAlign: 'right' }}>{r.count}</td><td style={{ textAlign: 'right' }}>{Number(r.weight)}</td>
                    </tr>
                  )))}
                {rows.length === 0 && <tr><td colSpan={4} className="wbc__empty">No stock for the selection.</td></tr>}
                {rows.length > 0 && <tr className="wsx__sub"><td colSpan={2} style={{ textAlign: 'center' }}>Total</td><td style={{ textAlign: 'right' }}>{total.c}</td><td style={{ textAlign: 'right' }}>{total.w}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
