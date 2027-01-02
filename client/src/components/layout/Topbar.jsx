/**
 * Top bar: menu button (mobile), user info and sign-out.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Menu } from 'lucide-react';
import { Avatar, Button } from '../ui-kit';
import { ROLE_LABELS } from '../../config/roles';
import { useAuth } from '../../context/AuthContext';
import ChangePassword from './ChangePassword';
import './Topbar.css';

export default function Topbar({ onMenuClick, menuOpen }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [changing, setChanging] = useState(false);

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <Button
        variant="ghost"
        icon={Menu}
        onClick={onMenuClick}
        aria-label="Open menu"
        aria-controls="app-sidebar"
        aria-expanded={menuOpen}
        className="topbar__menu"
      />

      <div className="topbar__spacer" />

      <div className="topbar__actions">
        <div className="topbar__user">
          <Avatar name={user?.name} />
          <div className="topbar__user-text">
            <span className="topbar__user-name">{user?.name}</span>
            <span className="topbar__user-role">{ROLE_LABELS[user?.role] || user?.role}</span>
          </div>
        </div>

        <Button variant="ghost" icon={KeyRound} onClick={() => setChanging(true)} aria-label="Change password" title="Change password" />
        <Button variant="ghost" icon={LogOut} onClick={handleSignOut} aria-label="Sign out" title="Sign out" />
      </div>
      {changing && <ChangePassword onClose={() => setChanging(false)} onChanged={() => { window.alert('Password changed. Sign in with the new password.'); handleSignOut(); }} />}
    </header>
  );
}
