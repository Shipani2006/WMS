import { useEffect, useRef, useState } from 'react';

/** Dropdown with a search box and checkboxes, like the old screens. value = array of selected option values (strings). */
export default function MultiSelect({ id, label, options, value, onChange, error, limit = Infinity, allBox = true }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef(null);

  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  const all = options.length > 0 && value.length === options.length;
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const names = options.filter((o) => value.includes(o.value)).map((o) => o.label);
  const text = value.length === 0 ? 'Select multiple...' : all ? 'All' : names.length <= 1 ? names[0] : `${names.length} selected`;

  return (
    <div className="wsx__field wsx__ms" ref={box}>
      <label htmlFor={id}>{label}</label>
      <button id={id} type="button" className={`wsx__ms-btn${value.length ? '' : ' wsx__ms-btn--empty'}`} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span>{text}</span><span aria-hidden="true">&#9662;</span>
      </button>
      {error && <span className="wsx__err" role="alert">{error}</span>}
      {open && (
        <div className="wsx__ms-pop" role="listbox" aria-multiselectable="true">
          <input className="wsx__ms-search" type="text" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${label}`} autoFocus />
          <ul>
            {allBox
              ? <li className={all ? 'is-on' : ''}><label><input type="checkbox" checked={all} onChange={() => onChange(all ? [] : options.map((o) => o.value))} /> All</label></li>
              : value.length > 0 && <li><label><input type="checkbox" checked onChange={() => onChange([])} /> Clear {value.length} selected</label></li>}
            {shown.slice(0, limit).map((o) => (
              <li key={o.value}><label><input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} /> {o.label}</label></li>
            ))}
            {shown.length > limit && <li className="wsx__ms-none">{shown.length - limit} more: type to search</li>}
            {shown.length === 0 && <li className="wsx__ms-none">No match</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
