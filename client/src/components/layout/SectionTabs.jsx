/**
 * Tab strip for sidebar tabs that have more than one page (WMS Trans: Overview, Transporters, ...).
 * Built from config/menu.js, so it follows the signed-in user's role.
 */
import { NavLink, useLocation } from 'react-router-dom';
import { getSectionPages, sectionOfPath } from '../../config/menu';
import { useAuth } from '../../context/AuthContext';
import './SectionTabs.css';

export default function SectionTabs() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const section = sectionOfPath(pathname);
  const pages = section ? getSectionPages(user?.role, section) : [];
  if (pages.length < 2) return null;

  return (
    <nav className="section-tabs" aria-label="Section pages">
      {pages.map(({ key, label, path }) => (
        <NavLink key={key} to={path} className={({ isActive }) => ['section-tabs__tab', isActive && 'section-tabs__tab--active'].filter(Boolean).join(' ')}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
