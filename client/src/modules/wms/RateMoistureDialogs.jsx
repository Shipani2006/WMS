import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui-kit';

/**
 * The Rate Adjust and Add Moisture/Rust popups of the old desktop software.
 * Purchase (Net Entry) and Weighment Entry both price a material the same way,
 * so they share these rather than each growing its own copy.
 */

const r2 = (n) => Math.round(n * 100) / 100;

/** The final rate a row is priced at: the adjusted figure if one was set, else the master rate. */
export const finalRateOf = (it) => r2((Number(it.rateAdjust) || 0) || (Number(it.rate) || 0));

/** One minus / value / plus line of the Rate Adjust popup. */
function RateSpinner({ label, value, set, min = 0 }) {
  const bump = (by) => set((v) => r2(Math.max(min, (Number(v) || 0) + by)));
  return (
    <div className="rateadj__field">
      <span className="rateadj__cap">{label}</span>
      <div className="rateadj__row">
        <button type="button" className="rateadj__btn rateadj__btn--minus" aria-label={`Decrease ${label}`}
          onClick={() => bump(-1)}>&minus;</button>
        <input className="rateadj__val" type="number" step="0.01" aria-label={label}
          value={value} onChange={(e) => set(e.target.value === '' ? 0 : Number(e.target.value))} />
        <button type="button" className="rateadj__btn rateadj__btn--plus" aria-label={`Increase ${label}`}
          onClick={() => bump(1)}>+</button>
      </div>
    </div>
  );
}

/**
 * Add Moisture/Rust popup, as the old desktop software has it: the figure is never
 * typed into the Details table — the row's + button opens this, and each deduction
 * is entered as a Type and a Weight, listed below, and kept with Save.
 */
export function MoistureDialog({ row, onCancel, onSave }) {
  const [lines, setLines] = useState(Array.isArray(row.moistureLines) ? row.moistureLines : []);
  const [type, setType] = useState('');
  const [weight, setWeight] = useState('');
  const [editing, setEditing] = useState(-1); // which line the fields are editing, -1 = adding
  const [err, setErr] = useState('');
  const total = lines.reduce((t, l) => t + (Number(l.weight) || 0), 0);

  const clear = () => { setType(''); setWeight(''); setEditing(-1); setErr(''); };
  const add = () => {
    if (!type) return setErr('Choose a type.');
    if (!(Number(weight) > 0)) return setErr('Enter a weight.');
    const line = { type, weight: Number(weight) };
    setLines((l) => (editing >= 0 ? l.map((x, i) => (i === editing ? line : x)) : [...l, line]));
    clear();
  };

  // a figure typed but not yet added still counts; it must not be dropped silently
  const save = () => {
    if (!type && weight === '') return onSave(lines, r2(total));
    if (!type) return setErr('Choose a type.');
    if (!(Number(weight) > 0)) return setErr('Enter a weight, or press Clear.');
    const line = { type, weight: Number(weight) };
    const all = editing >= 0 ? lines.map((x, i) => (i === editing ? line : x)) : [...lines, line];
    return onSave(all, r2(all.reduce((t, l) => t + Number(l.weight), 0)));
  };

  return (
    <Modal title="Add Moisture/Rust" size="sm" onClose={onCancel}
      footer={<button type="button" className="wbc__btn wbc__btn--blue" onClick={save}>Save</button>}>
      <div className="moist">
        <div className="moist__form">
          <label htmlFor="moist-type">Type</label>
          <select id="moist-type" value={type} onChange={(e) => { setType(e.target.value); setErr(''); }}>
            <option value="">--Type--</option>
            <option value="Moisture">Moisture</option>
            <option value="Rust">Rust</option>
          </select>
          <label htmlFor="moist-wt">Weight</label>
          <input id="moist-wt" type="number" min="0" step="0.01" value={weight}
            onChange={(e) => { setWeight(e.target.value); setErr(''); }} />
        </div>
        <div className="moist__actions">
          <button type="button" className="wbc__btn wbc__btn--blue" onClick={add}>{editing >= 0 ? 'Update' : 'Add'}</button>
          <button type="button" className="wbc__btn" onClick={clear}>Clear</button>
        </div>
        {err && <p className="moist__err" role="alert">{err}</p>}
        <table className="wbc__table moist__table">
          <thead><tr><th>Type</th><th>Weight</th><th>Edit</th><th>Delete</th></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{l.type}</td>
                <td className="wbc__num">{l.weight}</td>
                <td><button type="button" className="wbc__icon" aria-label={`Edit ${l.type}`}
                  onClick={() => { setType(l.type); setWeight(String(l.weight)); setEditing(i); setErr(''); }}><Pencil size={12} aria-hidden="true" /></button></td>
                <td><button type="button" className="wbc__icon" aria-label={`Delete ${l.type}`}
                  onClick={() => { setLines((x) => x.filter((_, idx) => idx !== i)); clear(); }}><Trash2 size={13} aria-hidden="true" /></button></td>
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={4} className="wbc__empty">Nothing added.</td></tr>}
          </tbody>
          {lines.length > 0 && <tfoot><tr><th>Total</th><th className="wbc__num">{r2(total)}</th><th /><th /></tr></tfoot>}
        </table>
      </div>
    </Modal>
  );
}

/**
 * Rate Adjust popup, as the old desktop software has it: the rate is never typed
 * straight into the table. It opens on the rate already set for the material, the
 * operator steps it with minus and plus, and Ok puts the figure it closes on into
 * Rate Adjust — which is then the final rate the bill is priced at.
 */
export function RateAdjustDialog({ row, onCancel, onSave }) {
  const opening = Number(row.rateAdjust) || Number(row.rate) || 0;
  const [rate, setRate] = useState(opening);

  return (
    <Modal title="Rate Adjust" size="sm" onClose={onCancel}
      footer={<>
        <button type="button" className="wbc__btn wbc__btn--green" onClick={() => onSave(0)}>Reset</button>
        {/* the set rate left as it is means nothing was adjusted */}
        <button type="button" className="wbc__btn wbc__btn--blue" onClick={() => { const v = r2(Number(rate) || 0); onSave(v === r2(Number(row.rate) || 0) ? 0 : v); }}>Ok</button>
      </>}>
      <div className="rateadj">
        <RateSpinner label="Rate (₹)" value={rate} set={setRate} />
        <p className="rateadj__final">Set for this material: <strong>₹ {r2(Number(row.rate) || 0)}</strong></p>
      </div>
    </Modal>
  );
}

