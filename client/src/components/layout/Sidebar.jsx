/**
 * Left navigation, built from config/menu.js for the signed-in user's role.
 *  - normally: the 3 main tabs (Dashboard, WMS, WMS Trans)
 *  - inside a tab that has several pages (WMS Trans): that tab's own menu (see SectionMenu)
 *    with a Home link back to the 3 main tabs
 *  - desktop (>= 1024px): full width with labels
 *  - tablet (768-1023px): icons only, label shown as a tooltip (title)
 *  - mobile (<= 767px): hidden; slides in as a drawer when `open`
 */
import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeft, X } from 'lucide-react';
import { Button, Logo } from '../ui-kit';
import { SECTIONS, getSectionPages, getSectionsForRole, sectionOfPath } from '../../config/menu';
import { useAuth } from '../../context/AuthContext';
import SectionMenu from './SectionMenu';
import './Sidebar.css';

export default function Sidebar({ open, onClose }) {
  const { user } = useAuth();
  const items = getSectionsForRole(user?.role);
  const { pathname } = useLocation();
  const activeSection = sectionOfPath(pathname);
  // A tab with several pages (WMS Trans) takes over the sidebar with its own menu.
  const hasMenu = activeSection && getSectionPages(user?.role, activeSection).length > 1;
  const sectionLabel = SECTIONS.find((x) => x.key === activeSection)?.label;
  const homePath = items[0]?.path || '/';

  return (
    <aside
      id="app-sidebar"
      className={['sidebar', open && 'sidebar--open', hasMenu && 'sidebar--section'].filter(Boolean).join(' ')}
      aria-label="Main navigation"
    >
      <div className="sidebar__brand">
        <Logo variant="full" className="sidebar__logo sidebar__logo--full" />
        <Logo variant="mark" className="sidebar__logo sidebar__logo--mark" />
        <Button
          variant="ghost"
          size="sm"
          icon={X}
          onClick={onClose}
          aria-label="Close menu"
          className="sidebar__close"
        />
      </div>

      {hasMenu ? (
        <nav className="sidebar__nav" aria-label={`${sectionLabel} pages`}>
          <NavLink to={homePath} onClick={onClose} className="sidebar__back">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Home</span>
          </NavLink>
          <p className="sidebar__section-title">{sectionLabel}</p>
          <SectionMenu onNavigate={onClose} />
        </nav>
      ) : (
        <nav className="sidebar__nav">
          <ul className="sidebar__list">
            {items.map(({ key, label, path, icon: Icon }) => (
              <li key={key}>
                <NavLink
                  to={path}
                  title={label}
                  onClick={onClose}
                  className={['sidebar__link', activeSection === key && 'sidebar__link--active'].filter(Boolean).join(' ')}
                >
                  <Icon size={20} aria-hidden="true" className="sidebar__icon" />
                  <span className="sidebar__label">{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </aside>
  );
}
