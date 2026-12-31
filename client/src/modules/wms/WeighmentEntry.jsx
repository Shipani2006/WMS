import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { MoistureDialog, RateAdjustDialog, finalRateOf } from './RateMoistureDialogs';
import WeighmentSlip from './WeighmentSlip';
import { wmsService } from './wmsService';
import { api, getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useHistory } from './useHistory';
import { AuthImg, placeOf, BillMarks, newToken, useStation, withPhotos } from './weighbridge';
import './wms.css';

const EMPTY = {
  vehicleNumber: '', transactionType: '', locationType: '', partnerId: '', partyId: '', partyName: '', weighType: '',
  weighbridge: 'Weighment One', materialId: '', weight: 0, supervisorName: '', remarks: '',
};

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB') : '');

/** Prints the slip/invoice block. It is visible only while printing (see wms.css). */
function printDoc(setPrintMode, mode) {
  setPrintMode(mode);
  document.body.classList.add('wms-printing');
  setTimeout(() => {
    window.print();
    document.body.classList.remove('wms-printing');
    setPrintMode(null);
  }, 250); // long enough for the embedded photos to be drawn
}

/** Type-ahead box: searches the Business Partner master as you type and only accepts a picked party. */
export function PartnerPicker({ id, kind, text, disabled, onText, onPick, locationId }) {
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || disabled) return undefined;
    let stale = false;
    const t = setTimeout(() => wmsService.partners(kind, text, locationId).then((rows) => { if (!stale) setList(rows); }).catch(() => { if (!stale) setList([]); }), 200);
    return () => { stale = true; clearTimeout(t); };
  }, [text, kind, open, disabled, locationId]);
  // names that occur more than once get their GSTIN (or id) shown beside them
  const seen = new Set(); const twins = new Set();
  for (const p of list) { const k = p.name.toLowerCase(); (seen.has(k) ? twins : seen).add(k); }
  return (
    <div className="wbc__picker">
      <input id={id} value={text} disabled={disabled} autoComplete="off" placeholder="Type to search" role="combobox" aria-expanded={open}
        onChange={(e) => { onText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && !disabled && (
        <ul className="wbc__picklist" role="listbox" onMouseDown={(e) => e.preventDefault()}>{/* keeps the list open while its scrollbar is used */}
          {list.map((p) => <li key={`${p.source || 'p'}:${p.id}`} role="option" onMouseDown={() => { onPick(p); setOpen(false); }}>{p.name}{p.type.toLowerCase() !== kind && <small> ({p.type})</small>}{twins.has(p.name.toLowerCase()) && <small> · {p.gstin || `ID ${p.id}`}</small>}</li>)}
          {list.length === 0 && <li className="is-empty">No match</li>}
        </ul>
      )}
    </div>
  );
}

/**
 * What a camera sees right now. The frame is replaced every second or so while
 * the box is empty, which is how the operator lines the lorry up; once the
 * weight is taken the captured still takes over and this stops.
 */
function LiveCam({ bridge, station, camera, every = 1200 }) {
  const [url, setUrl] = useState('');
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (!bridge) return undefined;
    let stopped = false;
    let current = '';
    let timer;
    const pull = async () => {
      try {
        const r = await api.get(`/wms/weighbridge/live/${camera}`, { params: { bridge, station }, responseType: 'blob' });
        if (stopped) return;
        const next = URL.createObjectURL(r.data);
        if (current) URL.revokeObjectURL(current);
        current = next;
        setUrl(next);
        setDown(false);
      } catch {
        if (!stopped) setDown(true);
      } finally {
        if (!stopped) timer = setTimeout(pull, every);
      }
    };
    pull();
    return () => { stopped = true; clearTimeout(timer); if (current) URL.revokeObjectURL(current); };
  }, [bridge, station, camera, every]);

  if (down || !url) return null;
  return (
    <>
      <img src={url} alt={`Camera ${camera}, live`} />
      <span className="wbc__cam-live">LIVE</span>
    </>
  );
}

// Moisture / Rust is a weight in kg that is not paid for.
const amount = (it) => Math.round(it.finalRate * Math.max(0, Number(it.materialWeight || 0) - Number(it.moisture || 0)) * 100) / 100;

export default function WeighmentEntry() {
  const [opts, setOpts] = useState({ parties: [], materials: [], supervisors: [], bridges: [], locationTypes: [] });
  const [form, setForm] = useState(EMPTY);
  const [gross, setGross] = useState(0);
  const [faked, setFaked] = useState({});
  // Groups this entry's photos before the bill exists. Finish hands it to the
  // server, which attaches the shots to the saved bill.
  const [photoToken, setPhotoToken] = useState(newToken);
  const [shots, setShots] = useState([]);
  const [camNote, setCamNote] = useState('');
  const [uploading, setUploading] = useState('');
  // 0 when the bridge has no cameras, so the boxes stay plain pickers
  const [camCount, setCamCount] = useState(0);
  const [tare, setTare] = useState(0);
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState(null);
  const [weighedAt, setWeighedAt] = useState({}); // when each weight was read: In / Out time on the bill
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [printMode, setPrintMode] = useState(null);
  const [printBill, setPrintBill] = useState(null); // the saved bill with its photos inside
  const [rateRow, setRateRow] = useState(-1); // which row's Rate Adjust popup is open
  const [moistRow, setMoistRow] = useState(-1); // which row's Add Moisture/Rust popup is open
  const { user } = useAuth();
  const canCorrect = ['admin', 'head', 'supervisor'].includes(user?.role);
  const mayType = user?.role === 'admin'; // the server holds the same rule
  const { station, picker, locationId } = useStation();
  const capturing = useRef(new Set()); // photos still on their way

  const entry = useRef(0); // changes whenever the entry or the leg changes, so a late answer is dropped
  const adding = useRef(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fail = (text) => setMsg({ type: 'error', text });
  const { history, q, setQ, loadHistory } = useHistory();

  useEffect(() => {
    wmsService.options().then(setOpts).catch(() => setMsg({ type: 'error', text: 'Could not load the lists.' }));
  }, []);

  const direction = form.transactionType === 'Purchase' ? 'IN' : form.transactionType === 'Sales' ? 'OUT' : 'OUT';
  const partyKind = form.transactionType === 'Purchase' ? 'vendor' : 'customer';
  const materialWeight = gross > 0 && tare > 0 && gross > tare ? gross - tare : 0;
  // What the materials already added come to, and what is still on the lorry.
  // The Load reading is the lorry plus its load, so taking each material off it
  // in turn leaves the empty lorry: the balance should end at the Tare.
  const used = Math.round(items.reduce((t, it) => t + (Number(it.materialWeight) || 0), 0) * 100) / 100;
  const balance = Math.round((gross - used) * 100) / 100;
  // Load and Empty are the lorry, weighed on Weighment One. A Transaction is a
  // single material on its own, weighed on Weighment Two.
  const bridgeFor = (leg) => (leg === 'Transaction' ? 'Weighment Two' : 'Weighment One');
  // Only a Transaction weighs a material, so only a Transaction picks one.
  const picksMaterial = form.weighType === 'Transaction';
  const pickLeg = (e) => {
    const leg = e.target.value;
    entry.current += 1;
    setForm((f) => ({
      ...f, weighType: leg, weight: 0,
      weighbridge: leg ? bridgeFor(leg) : f.weighbridge,
      // leaving a Transaction drops whatever material was chosen, so a Load or
      // Empty weighing can never carry one by accident
      materialId: leg === 'Transaction' ? f.materialId : '',
    }));
  };
  // ask the chosen bridge what it has; a bridge with no agent answers 0
  useEffect(() => {
    let dropped = false;
    if (!form.weighbridge) { setCamCount(0); return undefined; }
    wmsService.cameras(form.weighbridge, station)
      .then((r) => { if (!dropped) setCamCount(Number(r?.count) || 0); })
      .catch(() => { if (!dropped) setCamCount(0); });
    return () => { dropped = true; };
  }, [form.weighbridge, station]);

  const locked = Boolean(saved);
  // Details reads like the old software: a row for the Load weighing, a row per
  // material weighed on Weighment Two, then a row for the Empty weighing. The
  // Gross Weight on a material row is what was still on the lorry before that
  // material came off, so the figure drops down the column.
  const wt = (it) => ((it.weighed || locked || items.length !== 1) ? Number(it.materialWeight) || 0 : materialWeight);
  const grossBefore = (i) => Math.round((gross - items.slice(0, i).reduce((t, x) => t + wt(x), 0)) * 100) / 100;
  const legTop = gross > 0 ? 1 : 0;

  // A material weighed on a bridge with no agent is invented too, so it has to
  // raise the same warning as an invented Load or Empty. Without this a test
  // material weight could reach a real bill unflagged.
  const fakedLegs = ['Load', 'Transaction', 'Empty'].filter((leg) => faked[leg]);
  const anyFaked = fakedLegs.length > 0;

  /**
   * Put a chosen picture into one of the four boxes. Used when a bridge has no
   * camera yet, or when one failed and the operator has a phone photo instead.
   */
  const addPhoto = async (leg, camera, file) => {
    setMsg(null);
    if (saved) return fail('This bill is already saved; its photos cannot be changed here.');
    if (!/^image\/(jpeg|png)$/.test(file.type)) return fail('Choose a JPEG or PNG picture.');
    if (file.size > 10 * 1024 * 1024) return fail('That picture is larger than 10 MB. Please use a smaller one.');
    setUploading(`${leg}${camera}`);
    try {
      const p = await wmsService.uploadPhoto(photoToken, leg, camera, file, form.weighbridge);
      // cache-bust, or the browser shows the picture this slot held before
      const url = `${p.url}?v=${Date.now()}`;
      setShots((prev) => [...prev.filter((x) => !(x.leg === leg && x.camera === camera)), { ...p, leg, url }]);
      setCamNote('');
    } catch (e) {
      fail(getErrorMessage(e, 'Could not add that photo.'));
    } finally {
      setUploading('');
    }
  };

  const clear = () => { entry.current += 1; setWeighedAt({}); setForm(EMPTY); setGross(0); setTare(0); setItems([]); setSaved(null); setMsg(null); setFaked({}); setShots([]); setCamNote(''); setUploading(''); setPhotoToken(newToken()); };

  const getWeight = async () => {
    setMsg(null);
    const asked = entry.current;
    if (!form.weighbridge) return fail('Select a weighbridge.');
    if (!form.weighType) return fail('Select Load, Transaction or Empty in the second Type box first.');
    if (form.weighType === 'Transaction') {
      // One material on the bridge by itself. It does not move Gross or Tare;
      // it is what comes off the balance when the material is added.
      if (!gross) return fail('Get the Load weight first, so there is a gross to take the material off.');
      try {
        const r = await wmsService.reading(form.weighbridge, balance > 0 ? balance : 0, 0, '', photoToken, station);
        if (asked !== entry.current) return;
        setForm((f) => ({ ...f, weight: r.weight }));
        setFaked((t) => ({ ...t, Transaction: Boolean(r.simulated) }));
      } catch (e) {
        fail(getErrorMessage(e, 'Could not read the weighbridge.'));
      }
      return;
    }
    const leg = form.weighType;
    if ((leg === 'Load' && gross) || (leg === 'Empty' && tare)) return fail(`The ${leg} weighing is already in Details. Clear the entry to weigh it again.`);
    // two requests together: the weight shows at once, the photos arrive after it
    const photos = wmsService.capture(form.weighbridge, leg, photoToken, station);
    photos.catch(() => {});
    try {
      const r = await wmsService.reading(form.weighbridge, leg === 'Empty' ? gross : 0, leg === 'Load' ? tare : 0, leg, photoToken, station);
      if (asked !== entry.current) return undefined;
      setWeighedAt((t) => ({ ...t, [leg]: new Date().toISOString() }));
      // only the box: Add is what puts the weighing into Details, so a figure
      // typed by the admin and one read off the bridge travel the same road
      setForm((f) => ({ ...f, weight: r.weight }));
      // A simulated weight must stay visible until the bill is saved. A message
      // here would not: the next action clears it, so it is gone by Finish.
      setFaked((t) => ({ ...t, [leg]: Boolean(r.simulated) }));
    } catch (e) {
      return fail(getErrorMessage(e, 'Could not read the weighbridge.'));
    }
    const shoot = photos.then((got) => {
      if (asked !== entry.current) return;
      // Shots of this leg replace any earlier retake of the same leg.
      const taken = got?.taken || [];
      const failed = got?.failed || [];
      setShots((prev) => [...prev.filter((p) => p.leg !== leg), ...taken.map((p) => ({ ...p, leg, url: `${p.url}?v=${Date.now()}` }))]);
      setCamNote(
        taken.length ? (failed.length ? `${taken.length} photo(s) taken; camera ${failed.map((f) => f.camera).join(', ')} failed.` : '')
          : `No photo was taken: ${got?.reason || failed.map((f) => `camera ${f.camera} (${f.error})`).join('; ')}.`
      );
    }).catch((e) => {
      if (asked === entry.current) setCamNote(`No photo was taken: ${getErrorMessage(e, 'the cameras could not be reached')}.`);
    }).finally(() => capturing.current.delete(shoot));
    capturing.current.add(shoot);
    return undefined;
  };

  const addItem = async () => {
    setMsg(null);
    if (!form.weighType) return fail('Choose Load, Transaction or Empty in the second Type box first.');
    const own = Math.round((Number(form.weight) || 0) * 100) / 100;
    if (own <= 0) return fail('Enter the weight, or press Get Weight, before adding it.');

    // Load is the lorry and its load together. It opens the entry, and every
    // material afterwards comes off it.
    if (form.weighType === 'Load') {
      if (gross) return fail('The Load weighing is already in Details. Clear the entry to weigh it again.');
      setGross(own);
      setForm((f) => ({ ...f, weight: 0 }));
      return undefined;
    }

    // Empty is the bare lorry, and it closes the entry.
    if (form.weighType === 'Empty') {
      if (!gross) return fail('Add the Load weighing first.');
      if (tare) return fail('The Empty weighing is already in Details. Clear the entry to weigh it again.');
      if (own >= gross) return fail(`The empty lorry cannot weigh ${fmt(own)} kg when the loaded one weighed ${fmt(gross)} kg.`);
      setTare(own);
      setForm((f) => ({ ...f, weight: 0 }));
      return undefined;
    }

    // A Transaction is one material on its own, so it brings its own figure
    // and the balance drops by it.
    const m = opts.materials.find((x) => String(x.id) === String(form.materialId));
    if (!m) return fail('Select a material.');
    if (!gross) return fail('Add the Load weighing first.');
    if (tare) return fail('The Empty weighing is already in Details, so the entry is closed.');
    if (own > balance + 0.01) return fail(`Only ${fmt(balance)} kg is left on the lorry, but this material reads ${fmt(own)} kg.`);
    // The rate is the one already set for this material in WMS Trans > Masters >
    // Material Rate Update; it is shown, not typed, and adjusted on the Edit popup.
    if (adding.current) return undefined;
    adding.current = true;
    const asked = entry.current;
    let rate = 0;
    try {
      const r = await wmsService.materialRate(m.id, form.transactionType || 'Purchase', form.partnerId || 0, locationId);
      rate = Number(r?.rate) || 0;
    } catch { /* no rate set for this material yet: it starts at 0 and can be adjusted */ }
    adding.current = false;
    if (asked !== entry.current) return undefined;
    setItems((list) => [...list, {
      materialId: m.id, materialType: m.materialType, materialName: m.name, weighbridge: form.weighbridge,
      // what was still on the lorry before this material came off
      grossWeight: balance, materialWeight: own, weighed: true, rate, rateAdjust: 0, moisture: 0,
    }]);
    setForm((f) => ({ ...f, materialId: '', weight: 0 }));
    return undefined;
  };


  // the rate depends on who is buying or selling, so a change there re-prices the rows
  useEffect(() => {
    if (saved || items.length === 0) return undefined;
    let dropped = false;
    Promise.all(items.map((it) => wmsService.materialRate(it.materialId, form.transactionType || 'Purchase', form.partnerId || 0, locationId)
      .then((r) => Number(r?.rate) || 0).catch(() => null)))
      .then((rates) => {
        if (dropped) return;
        setItems((list) => list.map((it, i) => (rates[i] === null || rates[i] === undefined || rates[i] === Number(it.rate) ? it : { ...it, rate: rates[i] })));
      });
    return () => { dropped = true; };
  }, [form.transactionType, form.partnerId, locationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = async () => {
    setMsg(null);
    if (!form.vehicleNumber.trim()) return fail('Enter the vehicle number.');
    if (!form.transactionType) return fail('Select the transaction type.');
    if (!form.locationType) return fail('Select the type.');
    if (!form.partnerId && !form.partyId) return fail(`Select the ${partyKind === 'vendor' ? 'vendor' : 'customer'}.`);
    if (!gross || !tare) return fail('Get both the Load (gross) and Empty (tare) weights.');
    if (items.length === 0) return fail('Add at least one material.');
    if (items.some((it) => /BALE$/.test(it.materialName) && !(Number(it.bales) > 0))) return fail('Enter the number of bales.');
    // two weighings seldom agree to the kilo: one material is the whole net, and with several the last can be the rest
    let lines = items;
    {
      const sum = Math.round(items.reduce((s, it) => s + Number(it.materialWeight || 0), 0) * 100) / 100;
      const net = Math.round(materialWeight * 100) / 100;
      if (items.length === 1) lines = [{ ...items[0], materialWeight: net }];
      else if (Math.abs(sum - net) > 0.01) {
        const last = items[items.length - 1];
        const rest = Math.round((net - (sum - Number(last.materialWeight || 0))) * 100) / 100;
        const differ = `The material weights add up to ${sum} kg but the net weight is ${net} kg.`;
        if (rest <= 0) return fail(`${differ} Make them equal.`);
        if (!window.confirm(`${differ}\n\nRecord ${last.materialName} as the rest, ${rest} kg?`)) return undefined;
        lines = [...items.slice(0, -1), { ...last, materialWeight: rest }];
      }
    }
    setBusy(true);
    try {
      // the photos still arriving belong on this bill
      await Promise.all(capturing.current);
      const w = await wmsService.create({
        vehicleNumber: form.vehicleNumber, transactionType: form.transactionType, locationType: form.locationType,
        // a godown comes from the party master, a vendor from the partner master
        ...(form.partyId ? { partyId: Number(form.partyId) } : { partnerId: Number(form.partnerId) }),
        supervisorName: form.supervisorName, weighbridge: form.weighbridge,
        grossWeight: gross, tareWeight: tare, remarks: form.remarks, weighedAt: Object.values(weighedAt),
        photoToken,
        locationId,
        items: lines.map((it, i) => ({ ...it, grossWeight: grossBefore(i), rate: Number(it.rate) || 0, rateAdjust: Number(it.rateAdjust) || 0, moisture: Number(it.moisture) || 0 })),
      });
      setSaved(w);
      setItems(w.items);
      setMsg({ type: 'ok', text: `Saved. Bill number ${w.billNo}.` });
      loadHistory();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not save the weighment.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmBill = async () => {
    try {
      const w = await wmsService.confirm(saved.id);
      setSaved(w);
      setMsg({ type: 'ok', text: `Bill ${w.billNo} confirmed.` });
      loadHistory();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not confirm the bill.'));
    }
  };

  const deleteBill = async () => {
    if (!window.confirm(`Delete bill ${saved.billNo}?`)) return;
    try {
      await wmsService.remove(saved.id);
      const no = saved.billNo;
      clear();
      setMsg({ type: 'ok', text: `Bill ${no} deleted.` });
      loadHistory();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not delete the bill.'));
    }
  };

  const printIf = (mode) => async () => {
    if (!saved) return fail('Open or finish a weighment first.');
    setPrintBill(await withPhotos(saved));
    return printDoc(setPrintMode, mode);
  };
  // The Sub Items and Print cells carry the old software's symbols rather than
  // sitting empty. Sub Items has no screen behind it yet, so it says so instead
  // of pretending to work.
  const subItemsBtn = (
    <button type="button" className="wbc__icon" aria-label="Sub items" disabled
      title="Sub items are not kept on a weighment yet."><Layers size={13} aria-hidden="true" /></button>
  );
  const printBtn = (
    <button type="button" className="wbc__icon" aria-label="Print the weighment slip" title="Print"
      disabled={!saved} onClick={printIf('weighment')}><Printer size={13} aria-hidden="true" /></button>
  );

  const openRow = async (row) => {
    if (!saved && (gross || tare || items.length) && !window.confirm('The current entry is not saved. Discard it?')) return;
    try {
      const w = await wmsService.get(row.id);
      entry.current += 1;
      // nothing of the entry that was on screen belongs to this bill
      setShots([]); setCamNote(''); setFaked({}); setWeighedAt({}); setPhotoToken(newToken());
      const asked = entry.current;
      wmsService.billPhotos(w.id).then((got) => { if (asked === entry.current) setShots(got); }).catch(() => {});
      setSaved(w);
      setItems(w.items);
      setGross(Number(w.grossWeight));
      setTare(Number(w.tareWeight));
      setForm({
        ...EMPTY, vehicleNumber: w.vehicleNumber, transactionType: w.transactionType, locationType: w.locationType, partyId: w.partyId || '',
        partnerId: w.partnerId || '', partyName: w.partyName || '', weighbridge: w.weighbridge, supervisorName: w.supervisorName || '',
        remarks: w.remarks || '', weight: Number(w.tareWeight),
      });
      setMsg(null);
    } catch {
      fail('Could not open that entry.');
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Weighment Entry&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      {picker}
      <BillMarks bill={saved} />

      <div className="wbc__grid">
        {/* ---------- Entry ---------- */}
        <fieldset className="wbc__panel">
          <legend>Entry</legend>
          <fieldset className="wbc__inner" disabled={locked}>
          <div className="wbc__row">
            <label htmlFor="wb-veh">Vehicle Number</label>
            <div className="wbc__vehicle">
              <input id="wb-veh" value={form.vehicleNumber} onChange={set('vehicleNumber')} maxLength={20} />
              <button type="button" aria-label="Edit vehicle number" onClick={() => document.getElementById('wb-veh')?.focus()}><Pencil size={16} /></button>
            </div>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-tt">Transaction Type</label>
            <select id="wb-tt" value={form.transactionType} onChange={(e) => setForm((f) => ({
              ...f, transactionType: e.target.value, partnerId: '', partyName: '',
              // a sale leaves the yard: its type is Outside, and the box below is
              // closed so it cannot be set to anything else
              locationType: e.target.value === 'Sales' ? 'Outside' : '',
            }))}>
              <option value="">--Select Transaction Type --</option>
              <option>Purchase</option>
              <option>Sales</option>
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-lt">Type</label>
            {/* a sale leaves the yard, so its type is Outside and nothing else */}
            <select id="wb-lt" value={form.locationType} onChange={set('locationType')}
              disabled={!form.transactionType || form.transactionType === 'Sales'}
              title={form.transactionType === 'Sales' ? 'A sale always goes Outside.' : ''}>
              <option value="" />
              {opts.locationTypes.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-party">{partyKind === 'vendor' ? 'Vendor Name' : 'Customer Name'}</label>
            <PartnerPicker id="wb-party" locationId={locationId} kind={partyKind} disabled={!form.transactionType || locked} text={form.partyName}
              onText={(t) => setForm((f) => ({ ...f, partyName: t, partnerId: '', partyId: '' }))}
              onPick={(p) => setForm((f) => ({
                ...f, partyName: p.name,
                partnerId: p.source === 'godown' ? '' : p.id,
                partyId: p.source === 'godown' ? p.id : '',
              }))} />
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-wt">Type</label>
            <select id="wb-wt" value={form.weighType} onChange={pickLeg}>
              <option value="" />
              <option>Load</option>
              <option>Transaction</option>
              <option>Empty</option>
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-br">Weighment</label>
            {/* the Type decides the bridge: Load and Empty are the lorry on
                Weighment One, a Transaction is one material on Weighment Two */}
            <select id="wb-br" value={form.weighbridge} onChange={set('weighbridge')}
              disabled={Boolean(form.weighType)}
              title={form.weighType ? `${form.weighType} is weighed on ${bridgeFor(form.weighType)}.` : ''}>
              <option value="">--Select Weighment Bridge --</option>
              {opts.bridges.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-mat">Material</label>
            {/* Weighment One weighs the lorry, not a material, so the box is
                shut until the Type is Transaction */}
            <select id="wb-mat" value={form.materialId} onChange={set('materialId')}
              disabled={!picksMaterial}
              title={picksMaterial ? '' : 'Choose Transaction in the Type box to weigh a material on Weighment Two.'}>
              <option value="">{picksMaterial ? '' : '-- Transaction only --'}</option>
              {opts.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="wbc__row">
            <label htmlFor="wb-weight">Weight</label>
            {/* Get Weight fills this from the bridge, and it can also be typed:
                a bridge that will not read should not stop the entry */}
            <input id="wb-weight" className="wbc__big wbc__big--edit" type="number" min="0" step="0.01"
              value={form.weight} disabled={locked} readOnly={!mayType}
              title={mayType ? '' : 'Press Get Weight. Only the head-office admin can type a weight.'}
              onChange={(e) => setForm((f) => ({ ...f, weight: e.target.value === '' ? 0 : Number(e.target.value) }))} />
          </div>
          </fieldset>
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" disabled={busy} onClick={clear}>Clear</button>
            <button type="button" className="wbc__btn wbc__btn--green" data-key="F1" disabled={locked} onClick={getWeight}>Get Weight</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F2" disabled={locked || !form.weighType} onClick={addItem}
              title={form.weighType ? '' : 'Choose a Type first.'}>Add</button>
          </div>
        </fieldset>

        {/* ---------- Bill ---------- */}
        <div className="wbc__panel wbc__bill">
          <div className="wbc__billgrid">
            <div className="wbc__billfields">
              <div className="wbc__row"><label>Bill Number</label><input aria-label="Bill Number" value={saved?.billNo || ''} readOnly /></div>
              <div className="wbc__row">
                <label htmlFor="wb-sup">Grd Supervisor Name</label>
                <select id="wb-sup" value={form.supervisorName} onChange={set('supervisorName')} disabled={locked}>
                  <option value="">--Select Supervisor--</option>
                  {opts.supervisors.map((s) => <option key={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="wbc__row"><label>No Of Material</label><input aria-label="No Of Material" value={items.length} readOnly /></div>
              <div className="wbc__row"><label>Type</label><input aria-label="Type" value={direction} readOnly /></div>
              <div className="wbc__row"><label>Material Weight</label><output className="wbc__big">{fmt(saved ? saved.materialWeight : materialWeight)}</output></div>
              <div className="wbc__row"><label>Gross Weight</label><output className="wbc__big">{fmt(gross)}</output></div>
              <div className="wbc__row"><label>Tare Weight</label><output className="wbc__big">{fmt(tare)}</output></div>
            </div>
            <div className="wbc__cams" aria-label="Vehicle cameras">
              {['Load', 'Empty'].flatMap((leg) => [1, 2].map((n) => {
                const shot = shots.find((p) => p.leg === leg && p.camera === n);
                const busyHere = uploading === `${leg}${n}`;
                return (
                  <label key={`${leg}${n}`} className="wbc__cam" title={`${leg} ${n} — click to choose a photo`}>
                    {shot
                      ? <AuthImg src={shot.url} alt={`${leg} camera ${n}`} />
                      : <>
                          {camCount >= n && <LiveCam bridge={form.weighbridge} station={station} camera={n} />}
                          <span className="wbc__cam-empty">
                            {busyHere ? 'adding…' : camCount >= n ? <>{leg} {n}</> : <>{leg} {n}<br />add photo</>}
                          </span>
                        </>}
                    {shot && <span className="wbc__cam-swap">change</span>}
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      className="wbc__cam-file"
                      disabled={Boolean(saved) || busyHere}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto(leg, n, f); }}
                    />
                  </label>
                );
              }))}
            </div>
          </div>
          {camNote && !saved && <p className="wbc__camnote">{camNote}</p>}
          {anyFaked && !saved && (
            <p className="wbc__faked" role="alert">
              <b>TEST WEIGHT — no weighbridge connected.</b>{' '}
              {fakedLegs.length > 1
                ? `The ${fakedLegs.slice(0, -1).join(', ')} and ${fakedLegs[fakedLegs.length - 1]} readings were`
                : `The ${fakedLegs[0]} reading was`}
              {' '}invented by the app. Do not raise a real bill from this.
            </p>
          )}
          <div className="wbc__btns">
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F7" onClick={printIf('weighment')}>Weighment Print</button>
            <button type="button" className="wbc__btn wbc__btn--blue" data-key="F8" onClick={printIf('invoice')}>Invoice Print</button>
            {canCorrect && saved && saved.status !== 'confirmed' && (
              <>
                <button type="button" className="wbc__btn wbc__btn--darkgreen" onClick={confirmBill}>Confirm</button>
                <button type="button" className="wbc__btn wbc__btn--blue" onClick={deleteBill}>Delete Bill</button>
              </>
            )}
            <button type="button" className="wbc__btn wbc__btn--red" data-key="F9" disabled={locked || busy} onClick={finish}>{busy ? 'Saving…' : 'Finish'}</button>
          </div>
        </div>

        {/* ---------- Searching Entry ---------- */}
        <div className="wbc__panel wbc__search">
          <div className="wbc__legend">Searching Entry</div>
          <div className="wbc__searchbar">
            <input aria-label="Search entries" value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="button" data-key="F5" className="wbc__btn wbc__btn--blue wbc__btn--sm" onClick={loadHistory}>Refresh</button>
          </div>
          <div className="wbc__tablewrap">
            <table className="wbc__table">
              <thead><tr><th>Bill No</th><th>Vehicle Number</th><th>Transaction Type</th><th>InvoiceDate</th><th>{partyKind === 'vendor' ? 'Vendor' : 'Party'} Name</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className={saved?.id === h.id ? 'is-active' : ''} onClick={() => openRow(h)}>
                    <td>{h.billNo}{h.isTest ? <b className="wbc__testtag">TEST</b> : null}</td><td>{h.vehicleNumber}</td><td>{h.transactionType}</td><td>{fmtDate(h.createdAt)}</td><td>{h.partyName}</td>
                  </tr>
                ))}
                {history.length === 0 && <tr><td colSpan={5} className="wbc__empty">{q ? 'No matching bill.' : 'No entries yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="wbc__remarks">
            <label htmlFor="wb-rem">Remarks</label>
            <textarea id="wb-rem" value={form.remarks} onChange={set('remarks')} maxLength={500} disabled={locked} />
          </div>
        </div>
      </div>

      {/* ---------- Details ---------- */}
      <div className="wbc__details">
        <div className="wbc__legend">Details</div>
        {(() => {
          const sum = Math.round(items.reduce((s, it) => s + Number(it.materialWeight || 0), 0) * 100) / 100;
          const net = Math.round(materialWeight * 100) / 100;
          return items.length > 1 && !locked && Math.abs(sum - net) > 0.5
            ? <div className="wbc__mismatch" role="alert">Weight mismatch: the materials add up to {fmt(sum)} kg but gross &minus; tare is {fmt(net)} kg (difference {fmt(sum - net)} kg). Make them equal before you finish.</div>
            : null;
        })()}
        <div className="wbc__tablewrap">
          <table className="wbc__table">
            <thead>
              <tr>
                <th>Sno</th><th>Material Type</th><th>Material Name</th><th>Weighment Name</th><th>Gross Weight</th>
                <th>Material Weight</th><th>Rate (₹)</th><th>Rate Adjust (₹)</th><th>Edit</th><th>Final Rate (₹)</th><th>Moisture / Rust</th><th>Add</th><th>Sub Items</th><th>Print</th><th>Delete</th>
              </tr>
            </thead>
            <tbody>
              {gross > 0 && (
                <tr className="wbc__leg">
                  <td>1</td><td>Load</td><td /><td>Weighment One</td>
                  <td>{fmt(gross)}</td><td>0</td>
                  <td className="wbc__num">0.00</td><td /><td /><td className="wbc__num">0.00</td><td className="wbc__num">0</td>
                  <td /><td>{subItemsBtn}</td><td>{printBtn}</td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Delete the Load weighing" title="Delete" onClick={() => { setGross(0); setItems([]); }}><Trash2 size={13} aria-hidden="true" /></button>}</td>
                </tr>
              )}
              {items.map((it, i) => (
                <tr key={it.id || i}>
                  {/* the column names the weighing, as the old software does:
                      a material row is the Transaction between Load and Empty */}
                  <td>{i + 1 + legTop}</td><td>{it.weighed ? 'Transaction' : it.materialType}</td><td>{it.materialName}{/BALE$/.test(it.materialName) && (locked ? (it.bales ? ` (${it.bales} bales)` : '') : <input type="number" min="1" step="1" className="wbc__bales" placeholder="Bales" aria-label="Bales" value={it.bales ?? ''} onChange={(e) => setItems((l) => l.map((x, idx) => (idx === i ? { ...x, bales: e.target.value } : x)))} />)}</td><td>{it.weighbridge}</td>
                  <td>{fmt(grossBefore(i))}</td><td>{locked || it.weighed || items.length === 1 ? fmt(locked || it.weighed ? it.materialWeight : materialWeight) : <input type="number" min="0" step="0.01" value={it.materialWeight} aria-label="Material weight" onChange={(e) => setItems((l) => l.map((x, idx) => (idx === i ? { ...x, materialWeight: e.target.value } : x)))} />}</td>
                  <td className="wbc__num">{fmt(it.rate)}</td>
                  <td className="wbc__num">{fmt(it.rateAdjust)}</td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Edit rate" title="Edit rate" onClick={() => setRateRow(i)}><Pencil size={12} aria-hidden="true" /></button>}</td>
                  <td className="wbc__num">{fmt(locked ? it.finalRate : finalRateOf(it))}</td>
                  <td className="wbc__num">{fmt(it.moisture)}</td>
                  <td>{!locked && <button type="button" className="wbc__icon wbc__icon--add" aria-label="Add moisture or rust" title="Add Moisture/Rust" onClick={() => setMoistRow(i)}><Plus size={14} aria-hidden="true" /></button>}</td>
                  <td>{subItemsBtn}</td><td>{printBtn}</td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Delete row" onClick={() => setItems((l) => { const rest = l.filter((_, idx) => idx !== i); return rest.length === 1 && !rest[0].weighed ? [{ ...rest[0], materialWeight }] : rest; })}><Trash2 size={13} aria-hidden="true" /></button>}</td>
                </tr>
              ))}
              {tare > 0 && (
                <tr className="wbc__leg">
                  <td>{items.length + legTop + 1}</td><td>Empty</td><td /><td>Weighment One</td>
                  <td>{fmt(tare)}</td><td>0</td>
                  <td className="wbc__num">0.00</td><td /><td /><td className="wbc__num">0.00</td><td className="wbc__num">0</td>
                  <td /><td>{subItemsBtn}</td><td>{printBtn}</td>
                  <td>{!locked && <button type="button" className="wbc__icon" aria-label="Delete the Empty weighing" title="Delete" onClick={() => setTare(0)}><Trash2 size={13} aria-hidden="true" /></button>}</td>
                </tr>
              )}
              {items.length === 0 && gross === 0 && tare === 0 && <tr><td colSpan={15} className="wbc__empty">Nothing weighed in yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {rateRow >= 0 && items[rateRow] && (
        <RateAdjustDialog
          row={items[rateRow]}
          onCancel={() => setRateRow(-1)}
          onSave={(rateAdjust) => {
            setItems((l) => l.map((x, idx) => (idx === rateRow ? { ...x, rateAdjust } : x)));
            setRateRow(-1);
          }} />
      )}

      {moistRow >= 0 && items[moistRow] && (
        <MoistureDialog
          row={items[moistRow]}
          onCancel={() => setMoistRow(-1)}
          onSave={(moistureLines, moisture) => {
            setItems((l) => l.map((x, idx) => (idx === moistRow ? { ...x, moistureLines, moisture } : x)));
            setMoistRow(-1);
          }} />
      )}

      {printMode === 'weighment' && saved && <WeighmentSlip bill={printBill || saved} />}

      {printMode === 'invoice' && saved && (
        <div className="wms-print">
          <h2>{printMode === 'invoice' ? 'Invoice' : 'Weighment Slip'}</h2>
          <BillMarks bill={saved} />
          <p className="wms-print__sub">Weight Bridge Management &middot; {placeOf(saved.billNo)}</p>
          <table className="wms-print__meta"><tbody>
            <tr><th>Bill No</th><td>{saved.billNo}</td><th>Date</th><td>{fmtDateTime(saved.createdAt)}</td></tr>
            <tr><th>Vehicle</th><td>{saved.vehicleNumber}</td><th>Type</th><td>{saved.transactionType} ({saved.direction}) - {saved.locationType}</td></tr>
            <tr><th>{saved.transactionType === 'Purchase' ? 'Vendor' : 'Customer'}</th><td>{saved.partyName}</td><th>Weighbridge</th><td>{saved.weighbridge}</td></tr>
            <tr><th>Supervisor</th><td>{saved.supervisorName || '-'}</td><th>Eway Bill</th><td>{saved.ewayBillNo || '-'}</td></tr>
          </tbody></table>
          <table className="wms-print__items">
            <thead><tr><th>#</th><th>Material</th><th>Gross (kg)</th><th>Net (kg)</th>{saved.items.some((x) => x.bales) && <th>Bales</th>}
              {printMode === 'invoice' && <><th>Rate</th><th>Moisture / Rust (kg)</th><th>Amount</th></>}</tr></thead>
            <tbody>
              {saved.items.map((it, i) => (
                <tr key={it.id}>
                  <td>{i + 1}</td><td>{it.materialName}</td><td>{fmt(it.grossWeight)}</td><td>{fmt(it.materialWeight)}</td>{saved.items.some((x) => x.bales) && <td>{it.bales ?? ''}</td>}
                  {printMode === 'invoice' && <><td>{fmt(it.finalRate)}</td><td>{fmt(it.moisture)}</td>
                    <td>{fmt(amount(it))}</td></>}
                </tr>
              ))}
            </tbody>
          </table>
          {printMode === 'invoice' && <p>Total amount: <strong>₹ {fmt(saved.items.reduce((s, it) => s + amount(it), 0))}</strong></p>}
          <p>Gross {fmt(saved.grossWeight)} kg &minus; Tare {fmt(saved.tareWeight)} kg = <strong>Net {fmt(saved.materialWeight)} kg</strong></p>
          {saved.remarks && <p>Remarks: {saved.remarks}</p>}
        </div>
      )}
    </div>
  );
}
