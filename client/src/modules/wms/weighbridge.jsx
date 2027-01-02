/** What the three weighbridge screens share: the entry token, the Weighbridge PC box and the TEST mark. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getErrorMessage } from '../../services/api';
import { wmsService } from './wmsService';
import './wms.css';

// crypto.randomUUID only exists on https and localhost; the office LAN opens this over plain http
export const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

const KEPT = 'wms-weighbridge-pc';

// the godown a bill number starts with, as printed on the invoice
const PLACES = { CH: 'Cheemasandra, Bangalore', MV: 'Madhavaram', KD: 'Kundrathur', PD: 'Puducherry', CO: 'Coimbatore', HA: 'Harlur, Bangalore', TJ: 'Thanjavur', DA: 'Dasanapura, Bangalore', WG: 'Wagholi, Pune', BH: 'Bhosari, Pune', HY: 'Hyderabad' };
export const placeOf = (billNo) => PLACES[String(billNo || '').slice(0, 2)] || '';

/**
 * The weighbridge PCs this user may use. With one PC there is nothing to choose;
 * with several, the choice is remembered on this computer. It is never guessed.
 */
export function useStation() {
  const [list, setList] = useState([]);
  const [station, setStation] = useState(() => localStorage.getItem(KEPT) || '');

  useEffect(() => {
    wmsService.stations().then(setList).catch(() => setList([]));
  }, []);

  const names = [...new Set(list.map((s) => s.station))];
  const chosen = names.includes(station) ? station : '';
  const pick = (value) => { setStation(value); localStorage.setItem(KEPT, value); };
  const state = (name) => (list.some((s) => s.station === name && !s.connected) ? ' (not connected)' : '');

  const picker = names.length > 1 ? (
    <div className="wbc__station">
      <label htmlFor="wb-pc">Weighbridge PC</label>
      <select id="wb-pc" value={chosen} onChange={(e) => pick(e.target.value)}>
        <option value="">--Select PC--</option>
        {names.map((n) => <option key={n} value={n}>{n}{state(n)}</option>)}
      </select>
    </div>
  ) : null;
  // the godown the PC stands in: its bills and its vendors belong there, whoever is signed in
  const locationId = (list.find((s) => s.station === chosen) || (names.length === 1 ? list[0] : null))?.locationId;
  return { station: chosen, picker, locationId };
}

/**
 * Said on screen and on paper: a simulated bill must never pass for a real one,
 * and a weight that was typed instead of read is named.
 */
export function BillMarks({ bill }) {
  if (!bill) return null;
  // one material's weight is gross less tare, so it is not named again when either of those already is
  const repeated = bill.items?.length === 1 && [bill.grossSource, bill.tareSource].includes('typed');
  const typed = [
    bill.grossSource === 'typed' && 'Gross',
    bill.tareSource === 'typed' && 'Tare',
    ...(repeated ? [] : (bill.items || []).map((i) => i.weightSource === 'typed' && i.materialName)),
  ].filter(Boolean);
  return (
    <>
      {bill.isTest && <p className="wbc__testbill" role="alert">TEST BILL &mdash; simulated weight, not from a weighbridge. Not valid for billing.</p>}
      {typed.length > 0 && <p className="wbc__typedbill">TYPED WEIGHT (not read from the scale): {typed.join(', ')}</p>}
    </>
  );
}

/** The bill with its photos inside it, for printing: the print window opens too soon to fetch them afterwards. */
export async function withPhotos(bill) {
  try {
    return { ...bill, photos: await wmsService.billPhotos(bill.id, true) };
  } catch {
    return bill; // a bill still prints when its photos cannot be fetched
  }
}

/** A photo from the API. An <img> cannot send the login token, so the bytes are fetched and handed over as a blob. */
export function AuthImg({ src, alt }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dropped = false;
    let made = '';
    setUrl(''); setFailed(false);
    api.get(src, { responseType: 'blob' })
      .then((r) => { if (dropped) return; made = URL.createObjectURL(r.data); setUrl(made); })
      .catch(() => { if (!dropped) setFailed(true); });
    return () => { dropped = true; if (made) URL.revokeObjectURL(made); };
  }, [src]);
  if (failed) return <span className="wbc__cam-empty">no photo</span>;
  return url ? <img src={url} alt={alt} /> : <span className="wbc__cam-empty">&hellip;</span>;
}

/**
 * The lorry photos of one entry, for the screens without their own camera boxes:
 * taken beside Get Weight, waited for at Finish, shown again when a saved bill is opened.
 */
export function usePhotos(token, station) {
  const [shots, setShots] = useState([]);
  const [note, setNote] = useState('');
  const entry = useRef(0); // a late answer for an entry that was left is dropped
  const pending = useRef(new Set());

  const reset = useCallback(() => { entry.current += 1; setShots([]); setNote(''); }, []);

  const take = useCallback((bridge, leg) => {
    const asked = entry.current;
    const job = wmsService.capture(bridge, leg, token, station).then((got) => {
      if (asked !== entry.current) return;
      const taken = got?.taken || [];
      const failed = got?.failed || [];
      setShots((prev) => [...prev.filter((p) => p.leg !== leg), ...taken.map((p) => ({ ...p, leg, url: `${p.url}?v=${Date.now()}` }))]);
      setNote(taken.length
        ? (failed.length ? `${taken.length} photo(s) taken; camera ${failed.map((f) => f.camera).join(', ')} failed.` : '')
        : `No photo was taken: ${got?.reason || failed.map((f) => `camera ${f.camera} (${f.error})`).join('; ')}.`);
    }).catch((e) => {
      if (asked === entry.current) setNote(`No photo was taken: ${getErrorMessage(e, 'the cameras could not be reached')}.`);
    }).finally(() => pending.current.delete(job));
    pending.current.add(job);
  }, [token, station]);

  const wait = useCallback(() => Promise.all(pending.current), []);

  const open = useCallback((billId) => {
    reset();
    const asked = entry.current;
    wmsService.billPhotos(billId).then((rows) => { if (asked === entry.current) setShots(rows); }).catch(() => {});
  }, [reset]);

  return { shots, note, take, wait, reset, open };
}

/** Load 1-2 then Empty 1-2, the order the printed sorting bill expects. */
export function PhotoBoxes({ shots }) {
  return (
    <div className="wbc__cams" aria-label="Vehicle photos">
      {['Load', 'Empty'].flatMap((leg) => [1, 2].map((n) => {
        const shot = shots.find((p) => p.leg === leg && p.camera === n);
        return (
          <div key={`${leg}${n}`} className="wbc__cam">
            {shot ? <AuthImg src={shot.url} alt={`${leg} camera ${n}`} /> : <span className="wbc__cam-empty">{leg} {n}</span>}
          </div>
        );
      }))}
    </div>
  );
}
