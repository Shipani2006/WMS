/** Type a few letters, pick a Customer / Vendor from the list (the list comes from the server, 20 at a time). */
import { useEffect, useRef, useState } from 'react';
import { Input } from '../../../components/ui-kit';
import { mastersToolsService } from '../services/mastersToolsService';

/** value = { id, name } or null. type = 'Customer' | 'Vendor'. */
export default function PartyPicker({ label = 'Name', type, locationId, value, onChange, error, disabled }) {
  const [text, setText] = useState(value?.name || '');
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const typing = useRef(false); // clearing the pick because the user types must not clear the text
  useEffect(() => { if (typing.current) { typing.current = false; return; } setText(value?.name || ''); }, [value]);
  useEffect(() => { setOptions([]); }, [type, locationId]);

  useEffect(() => {
    if (!open || !type || !locationId) return undefined;
    let stale = false;
    const t = setTimeout(() => { mastersToolsService.partners({ type, locationId, q: text }).then((o) => { if (!stale) setOptions(o); }).catch(() => { if (!stale) setOptions([]); }); }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [open, text, type, locationId]);

  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <Input label={label} value={text} error={error} disabled={disabled || !type || !locationId} autoComplete="off"
        placeholder={!locationId ? 'Choose a location first' : !type ? 'Choose a type first' : 'Type to search'}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); if (value) { typing.current = true; onChange(null); } }} />
      {open && options.length > 0 && (
        <ul role="listbox" style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', margin: 0, padding: 'var(--space-1)', listStyle: 'none', maxHeight: 240, overflowY: 'auto', background: 'var(--color-surface, #fff)', border: '1px solid var(--color-border, #ddd)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md, 0 4px 12px rgba(0,0,0,.12))' }}>
          {options.map((o) => (
            <li key={o.id} role="option" aria-selected={value?.id === o.id}>
              <button type="button" onClick={() => { onChange(o); setText(o.name); setOpen(false); }}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: 'var(--space-2) var(--space-3)', background: 'none', border: 0, cursor: 'pointer', font: 'inherit' }}>
                {o.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
