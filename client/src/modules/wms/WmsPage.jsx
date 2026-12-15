/** WMS - Weighbridge management. Owned by the WMS developer. */
import { useEffect, useRef, useState } from 'react';
import { Scale } from 'lucide-react';
import PurchaseNetEntry from './PurchaseNetEntry';
import SalesOrderEntry from './SalesOrderEntry';
import WeighmentEntry from './WeighmentEntry';
import './wms.css';

function TruckArt() {
  return (
    <svg viewBox="0 0 320 170" className="wms-home__art" role="img" aria-label="Truck on a weighbridge">
      <polygon points="20,150 60,120 300,120 300,150" fill="#e07b39" />
      <polygon points="20,150 60,120 90,120 50,150" fill="#8a8f9c" />
      <rect x="100" y="30" width="150" height="80" rx="4" fill="#fff" stroke="#9aa3b5" />
      <rect x="100" y="30" width="150" height="14" fill="#2b5ea8" />
      <rect x="40" y="55" width="60" height="55" rx="6" fill="#2b5ea8" />
      <rect x="48" y="62" width="28" height="22" fill="#cfe3f8" />
      <rect x="36" y="100" width="215" height="12" fill="#3a3f4b" />
      {[66, 130, 190, 226].map((x) => <circle key={x} cx={x} cy="116" r="11" fill="#22252d" stroke="#9aa3b5" strokeWidth="3" />)}
    </svg>
  );
}

/** The WEIGHMENT menu, as in the weighbridge app. */
const SCREENS = [
  { key: 'entry', label: 'Weighbridge Entry', render: () => <WeighmentEntry /> },
  { key: 'sales', label: 'Sales', render: () => <SalesOrderEntry /> },
  { key: 'purchase', label: 'Purchase(Net Entry)', render: () => <PurchaseNetEntry /> },
];

export default function WmsPage() {
  const [view, setView] = useState('home'); // 'home' or a SCREENS key
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const screen = SCREENS.find((s) => s.key === view);

  return (
    <div>
      <nav className="wms-tabs" aria-label="WMS">
        <div className="wms-menu" ref={menuRef}>
          <button type="button" className={`wms-tabs__btn${screen ? ' is-active' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Scale size={18} aria-hidden="true" /> Weighment
          </button>
          {open && (
            <ul className="wms-menu__list" role="menu">
              {SCREENS.map((s) => (
                <li key={s.key} role="none">
                  <button type="button" role="menuitem" className={view === s.key ? 'is-on' : ''} onClick={() => { setView(s.key); setOpen(false); }}>{s.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {view !== 'home' && (
          <button type="button" className="wms-tabs__btn wms-tabs__btn--ghost" onClick={() => setView('home')}>Home</button>
        )}
      </nav>
      {screen ? (
        screen.render()
      ) : (
        <section className="wms-home">
          <h2>Weight Bridge Management System</h2>
          <TruckArt />
          <button type="button" className="wms-wb__btn wms-wb__btn--blue" onClick={() => setView('entry')}>Open Weighment Entry</button>
        </section>
      )}
    </div>
  );
}
