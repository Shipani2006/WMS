/** WMS - Weighbridge management, laid out like the weighbridge desktop app. Owned by the WMS developer. */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Scale } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import ConversionEntry from './ConversionEntry';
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
  { key: 'conversion', label: 'Conversion', render: () => <ConversionEntry /> },
  { key: 'sales', label: 'Sales', render: () => <SalesOrderEntry /> },
  { key: 'purchase', label: 'Purchase(Net Entry)', render: () => <PurchaseNetEntry /> },
];

const SHORTCUTS = { F1: 'F1', F2: 'F2', F5: 'F5', F7: 'F7', F8: 'F8', F9: 'F9' };

export default function WmsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState('home'); // 'home' or a SCREENS key
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  // F1, F2, F5, F7, F8, F9 and Ctrl+G press the matching button of the open screen.
  useEffect(() => {
    const onKey = (e) => {
      const key = e.ctrlKey && e.key.toLowerCase() === 'g' ? 'Ctrl+G' : SHORTCUTS[e.key];
      if (!key) return;
      const btn = document.querySelector(`.deskapp [data-key="${key}"]:not(:disabled)`);
      if (btn) { e.preventDefault(); btn.click(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const screen = SCREENS.find((s) => s.key === view);

  return (
    <div className="deskapp">
      <div className="deskapp__title">WeightBridge Management Bhosari- pune</div>
      <div className="deskapp__bar">
        <div className="deskapp__menu" ref={menuRef}>
          <button type="button" className={`deskapp__tool deskapp__tool--weigh${open ? ' is-open' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Scale size={20} aria-hidden="true" />
            <span>WEIGHMENT</span>
          </button>
          {open && (
            <ul className="deskapp__list" role="menu">
              {SCREENS.map((s) => (
                <li key={s.key} role="none">
                  <button type="button" role="menuitem" className={view === s.key ? 'is-on' : ''} onClick={() => { setView(s.key); setOpen(false); }}>{s.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className="deskapp__tool deskapp__tool--out" onClick={() => { logout(); navigate('/login', { replace: true }); }}>
          <LogOut size={20} aria-hidden="true" />
          <span>LOG OUT</span>
        </button>
        <div className="deskapp__welcome">Welcome, {user?.name}</div>
        <div className="deskapp__logo" aria-label="SPR Consultech"><b>SPR</b><span>CONSULTECH.</span></div>
      </div>

      <div className="deskapp__body">
        {screen ? screen.render() : (
          <section className="wms-home">
            <TruckArt />
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={() => setView('entry')}>Open Weighment Entry</button>
          </section>
        )}
      </div>

    </div>
  );
}
