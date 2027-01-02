import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { wmsService } from './wmsService';
import { getErrorMessage } from '../../services/api';
import './wms.css';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? d.split('-').reverse().join('-') : '');

/** Weighment > Conversion: weigh loose materials (From), then convert them into one bale material (To). */
export default function ConversionEntry() {
  const [opts, setOpts] = useState({ fromMaterials: [], toMaterials: [], bridges: [] });
  const [material, setMaterial] = useState('');
  const [bridge, setBridge] = useState('');
  const [weight, setWeight] = useState(0);
  const [rows, setRows] = useState([]);
  const [toMaterial, setToMaterial] = useState('');
  const [billNo, setBillNo] = useState('');
  const [history, setHistory] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [faked, setFaked] = useState(false); // the reading is invented: no weighbridge is connected

  const fail = (text) => setMsg({ type: 'error', text });
  const loadHistory = useCallback(() => wmsService.conversions().then(setHistory).catch(() => {}), []);

  useEffect(() => {
    wmsService.conversionOptions().then(setOpts).catch(() => fail('Could not load the lists.'));
    loadHistory();
  }, [loadHistory]);

  // The weighbridge shows a live reading once a material and a weighbridge are chosen.
  useEffect(() => {
    if (!material || !bridge) { setWeight(0); return undefined; }
    let alive = true;
    const read = () => wmsService.reading(bridge).then((r) => { if (alive) { setWeight(r.weight); setFaked(Boolean(r.simulated)); } }).catch(() => { if (alive) setWeight(0); });
    read();
    const t = setInterval(read, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [material, bridge]);

  const total = rows.reduce((a, r) => a + r.weight, 0);
  const found = history.filter((h) => `${h.billNo} ${fmtDate(h.billDate)}`.toLowerCase().includes(q.trim().toLowerCase()));

  const clear = () => { setMaterial(''); setBridge(''); setWeight(0); setFaked(false); setRows([]); setToMaterial(''); setBillNo(''); setMsg(null); };
  const add = () => {
    setMsg(null);
    if (!material) return fail('Select the material.');
    if (!bridge) return fail('Select the weighment.');
    if (!(weight > 0)) return fail('Weight is required.');
    setRows((l) => [...l, { materialName: material, weight }]);
    setMaterial('');
    setWeight(0);
  };
  const convert = async () => {
    setMsg(null);
    if (rows.length === 0) return fail('Add at least one material to convert.');
    if (!toMaterial) return fail('Select the material to convert to.');
    setBusy(true);
    try {
      let r;
      try {
        r = await wmsService.convert({ toMaterial, items: rows });
      } catch (e) {
        if (e.response?.status !== 409 || !e.response?.data?.data?.shortage) throw e;
        if (!window.confirm(`${e.response.data.message}\n\nConvert anyway? The loose stock will go negative.`)) { setBusy(false); return; }
        r = await wmsService.convert({ toMaterial, items: rows, allowShortage: true });
      }
      setBillNo(r.billNo);
      setMsg({ type: 'ok', text: `Converted. Bill number ${r.billNo}.` });
      setRows([]);
      loadHistory();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not convert.'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (h) => {
    if (!window.confirm(`Delete conversion bill ${h.billNo}? Its stock movement is reversed.`)) return;
    try { await wmsService.deleteConversion(h.id); setMsg({ type: 'ok', text: `${h.billNo} deleted.` }); loadHistory(); } catch (e) { fail(getErrorMessage(e, 'Could not delete.')); }
  };

  return (
    <div className="wbc wbc--conv">
      <h1 className="wbc__crumb">Weighment &gt; Conversion&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      {faked && <p className="wbc__faked" role="alert"><b>TEST WEIGHT — no weighbridge connected.</b> This reading was invented by the app.</p>}

      <div className="wbc__convgrid">
        <fieldset className="wbc__panel">
          <legend>From</legend>
          <div className="wbc__row">
            <label htmlFor="cv-mat">Material</label>
            <select id="cv-mat" value={material} onChange={(e) => setMaterial(e.target.value)}>
              <option value="">Select</option>
              {opts.fromMaterials.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="cv-br">Weightment</label>
            <select id="cv-br" value={bridge} onChange={(e) => setBridge(e.target.value)}>
              <option value="">Select</option>
              {opts.bridges.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label>Weight</label>
            <output className="wbc__big">{fmt(weight)}</output>
          </div>
          <div className="wbc__btns wbc__btns--left">
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F2" onClick={add}>Add</button>
          </div>
        </fieldset>

        <fieldset className="wbc__panel">
          <legend>To</legend>
          <div className="wbc__row">
            <label htmlFor="cv-to">Material</label>
            <select id="cv-to" value={toMaterial} onChange={(e) => setToMaterial(e.target.value)}>
              <option value="">Select</option>
              {opts.toMaterials.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="wbc__row"><label>Bill No</label><input aria-label="Bill No" value={billNo} readOnly /></div>
          <div className="wbc__row"><label>Weight</label><output className="wbc__big wbc__big--grey">{total ? fmt(total) : ''}</output></div>
          <div className="wbc__btns wbc__btns--left">
            <button type="button" className="wbc__btn wbc__btn--red" disabled={busy} onClick={convert}>{busy ? 'Converting…' : 'Convert'}</button>
          </div>
        </fieldset>

        <fieldset className="wbc__panel wbc__search">
          <legend>Search</legend>
          <div className="wbc__searchbar">
            <input aria-label="Search conversion bills" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="wbc__tablewrap wbc__tablewrap--grey">
            <table className="wbc__table">
              <thead><tr><th>BillNo</th><th>BillDate</th><th>Delete</th></tr></thead>
              <tbody>
                {found.map((h) => (
                  <tr key={h.id}>
                    <td>{h.billNo}</td><td>{fmtDate(h.billDate)}</td>
                    <td><button type="button" className="wbc__icon" aria-label={`Delete ${h.billNo}`} disabled={!h.deletable} onClick={() => remove(h)}><Trash2 size={13} aria-hidden="true" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
      </div>

      <fieldset className="wbc__panel wbc__details">
        <legend>Details</legend>
        <div className="wbc__tablewrap wbc__tablewrap--grey wbc__tablewrap--tall">
          <table className="wbc__table wbc__table--left">
            <thead><tr><th>MaterialName</th><th>Weight</th></tr></thead>
            <tbody>
              {rows.map((r, i) => <tr key={i}><td>{r.materialName}</td><td>{fmt(r.weight)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </fieldset>
    </div>
  );
}
