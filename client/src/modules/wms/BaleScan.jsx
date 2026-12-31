/** Bale QR scan: a hand scanner types the 40 characters of the sticker and presses Enter. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import { wmsService } from './wmsService';
import './wms.css';

const PLACES = { 1: 'CH', 2: 'MV', 3: 'KD', 4: 'PD', 5: 'CO', 6: 'HA', 7: 'TJ', 8: 'DA', 9: 'WG', 10: 'BH', 11: 'HY' };
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function BaleScan() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canCorrect = ['admin', 'head', 'supervisor'].includes(user?.role);
  const [locationId, setLocationId] = useState(user?.role === 'godown' ? '' : '10');
  const [rows, setRows] = useState([]);
  const [machines, setMachines] = useState([]);
  const [machine, setMachine] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(null);
  const box = useRef(null);
  const fail = (e, text) => setMsg({ type: 'error', text: getErrorMessage(e, text) });

  const load = useCallback(() => {
    wmsService.baleScans(locationId ? { locationId } : {}).then(setRows).catch((e) => fail(e, 'Could not load the scanned bales.'));
    wmsService.baleMachines().then(setMachines).catch(() => {});
  }, [locationId]);
  useEffect(() => { load(); box.current?.focus(); }, [load]);

  const scan = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    try {
      const b = await wmsService.scanBale(code, locationId || undefined);
      setMsg({ type: 'ok', text: `Bale ${b.baleNo} added: material ${b.materialId}, ${fmt(b.weight)} kg.` });
      load();
    } catch (err) {
      fail(err, 'Could not save that bale.');
    }
    setCode('');
    box.current?.focus();
  };

  // a sticker scanned by mistake can never be scanned again, so it has to be removable
  const remove = async (r) => {
    if (!window.confirm(`Remove bale ${r.baleNo} of ${r.qrDate} ${r.qrTime}? It can then be scanned again.`)) return;
    try {
      await wmsService.deleteBaleScan(r.id);
      setMsg({ type: 'ok', text: `Bale ${r.baleNo} removed.` });
      load();
    } catch (err) {
      fail(err, 'Could not remove that bale.');
    }
  };

  const addMachine = async (e) => {
    e.preventDefault();
    try {
      await wmsService.addBaleMachine(machine, locationId);
      setMachine('');
      setMsg({ type: 'ok', text: 'Bale machine saved.' });
      load();
    } catch (err) {
      fail(err, 'Could not save that machine.');
    }
  };

  return (
    <div className="wbc">
      <h1 className="wbc__crumb">Weighment &gt; Bale Scan&gt;</h1>
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}
      <div className="wbc__panel">
        {user?.role !== 'godown' && (
          <div className="wbc__station">
            <label htmlFor="bs-loc">Godown</label>
            <select id="bs-loc" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {Object.entries(PLACES).map(([id, c]) => <option key={id} value={id}>{c}</option>)}
            </select>
          </div>
        )}
        <form className="wbc__station" onSubmit={scan}>
          <label htmlFor="bs-code">Bale QR</label>
          <input id="bs-code" ref={box} value={code} onChange={(e) => setCode(e.target.value)} maxLength={44} size={46} autoComplete="off" placeholder="Scan the sticker" />
          <button type="submit" className="wbc__btn wbc__btn--green">Add</button>
        </form>
        {isAdmin && (
          <form className="wbc__station" onSubmit={addMachine}>
            <label htmlFor="bs-machine">Bale machine of this godown</label>
            <input id="bs-machine" value={machine} onChange={(e) => setMachine(e.target.value)} maxLength={7} placeholder="ATMVM02" />
            <button type="submit" className="wbc__btn wbc__btn--blue">Register</button>
            <small>{machines.filter((m) => String(m.locationId) === String(locationId)).map((m) => m.machineCode).join(', ') || 'none yet'}</small>
          </form>
        )}
      </div>
      <div className="wbc__details">
        <div className="wbc__legend">Scanned bales ({rows.length})</div>
        <div className="wbc__tablewrap">
          <table className="wbc__table">
            <thead><tr><th>Bale No</th><th>Material ID</th><th>Weight</th><th>Machine</th><th>QR Date</th><th>Scanned By</th>{canCorrect && <th aria-label="Remove" />}</tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.id}><td>{r.baleNo}</td><td>{r.materialId}</td><td className="wbc__num">{fmt(r.weight)}</td><td>{r.machineCode}</td><td>{r.qrDate} {r.qrTime}</td><td>{r.scannedBy}</td>{canCorrect && <td><button type="button" className="wbc__link" onClick={() => remove(r)}>Remove</button></td>}</tr>)}
              {rows.length === 0 && <tr><td colSpan={canCorrect ? 7 : 6} className="wbc__empty">No bales scanned yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
