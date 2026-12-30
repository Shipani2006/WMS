/** What the three weighbridge screens share: the entry token, the Weighbridge PC box and the TEST mark. */
import { useEffect, useState } from 'react';
import { wmsService } from './wmsService';
import './wms.css';

// crypto.randomUUID only exists on https and localhost; the office LAN opens this over plain http
export const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

const KEPT = 'wms-weighbridge-pc';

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
  return { station: chosen, picker };
}

/** Said on screen and on paper for a bill whose weight no scale ever gave. */
export function TestMark({ bill }) {
  if (!bill?.isTest) return null;
  return <p className="wbc__testbill" role="alert">TEST BILL &mdash; simulated weight, not from a weighbridge. Not valid for billing.</p>;
}
