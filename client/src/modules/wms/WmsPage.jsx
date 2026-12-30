/** WMS - Weighbridge management, laid out like the weighbridge desktop app. Owned by the WMS developer. */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Home, KeyRound, LogOut, Scale } from 'lucide-react';
import ChangePassword from '../../components/layout/ChangePassword';
import { ROLES } from '../../config/roles';
import { useAuth } from '../../context/AuthContext';
import BaleScan from './BaleScan';
import ConversionEntry from './ConversionEntry';
import PurchaseNetEntry from './PurchaseNetEntry';
import SalesOrderEntry from './SalesOrderEntry';
import WeighbridgeScene from './WeighbridgeScene';
import WeighmentEntry from './WeighmentEntry';
import './wms.css';

/** The WEIGHMENT menu, as in the weighbridge app. */
const SCREENS = [
  { key: 'entry', label: 'Weighbridge Entry', render: () => <WeighmentEntry /> },
  { key: 'conversion', label: 'Conversion', needsMoney: true, render: () => <ConversionEntry /> },
  { key: 'sales', label: 'Sales', render: () => <SalesOrderEntry /> },
  { key: 'purchase', label: 'Purchase(Net Entry)', render: () => <PurchaseNetEntry /> },
  { key: 'bales', label: 'Bale Scan', render: () => <BaleScan /> },
];

const SHORTCUTS = { F1: 'F1', F2: 'F2', F3: 'F3', F5: 'F5', F7: 'F7', F8: 'F8', F9: 'F9' };

export default function WmsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState('home'); // 'home' or a SCREENS key
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); menuRef.current?.querySelector('.deskapp__tool')?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  // F1, F2, F3, F5, F7, F8, F9 and Ctrl+G press the matching button of the open screen.
  useEffect(() => {
    const onKey = (e) => {
      const key = e.ctrlKey && e.key.toLowerCase() === 'g' ? 'Ctrl+G' : SHORTCUTS[e.key];
      if (!key) return;
      // a popup is open: the key must not press a button hidden behind it (nor reload the page)
      if (document.querySelector('[aria-modal="true"]')) { e.preventDefault(); return; }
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
        {/* the sidebar is hidden on this page, so this is the way back to the dashboard and WMS Trans */}
        {user?.role !== ROLES.GODOWN && (
          <button type="button" className="deskapp__tool deskapp__tool--home" onClick={() => navigate('/dashboard')}>
            <Home size={20} aria-hidden="true" />
            <span>HOME</span>
          </button>
        )}
        <div className="deskapp__menu" ref={menuRef}>
          <button type="button" className={`deskapp__tool deskapp__tool--weigh${open ? ' is-open' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Scale size={20} aria-hidden="true" />
            <span>WEIGHMENT</span>
          </button>
          {open && (
            <ul className="deskapp__list" role="menu">
              {SCREENS.filter((s) => !s.needsMoney || user?.role !== 'godown').map((s) => (
                <li key={s.key} role="none">
                  <button type="button" role="menuitem" className={view === s.key ? 'is-on' : ''} onClick={() => { setView(s.key); setOpen(false); }}>{s.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* there is no top bar on this page, so the password button lives here */}
        <button type="button" className="deskapp__tool deskapp__tool--home" onClick={() => setChanging(true)}>
          <KeyRound size={20} aria-hidden="true" />
          <span>PASSWORD</span>
        </button>
        <button type="button" className="deskapp__tool deskapp__tool--out" onClick={() => { logout(); navigate('/login', { replace: true }); }}>
          <LogOut size={20} aria-hidden="true" />
          <span>LOG OUT</span>
        </button>
        <div className="deskapp__welcome">Welcome, {user?.name}</div>
      </div>

      <div className={`deskapp__body${screen ? '' : ' deskapp__body--home'}`}>
        {screen ? screen.render() : (
          <section className="wms-home">
            <WeighbridgeScene />
            <button type="button" className="wbc__btn wbc__btn--blue" onClick={() => setView('entry')}>Open Weighment Entry</button>
          </section>
        )}
      </div>
      {changing && <ChangePassword onClose={() => setChanging(false)} onChanged={() => { window.alert('Password changed. Sign in with the new password.'); logout(); navigate('/login', { replace: true }); }} />}

    </div>
  );
}
