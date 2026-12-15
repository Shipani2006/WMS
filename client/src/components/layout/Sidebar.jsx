/**
 * Left navigation, built from config/menu.js for the signed-in user's role.
 *  - desktop (>= 1024px): full width with labels
 *  - tablet (768-1023px): icons only, label shown as a tooltip (title)
 *  - mobile (<= 767px): hidden; slides in as a drawer when `open`
 */
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { Button, Logo } from '../ui-kit';
import { getSectionPages, getSectionTree, getSectionsForRole, sectionOfPath } from '../../config/menu';
import { useAuth } from '../../context/AuthContext';
import './Sidebar.css';

export default function Sidebar({ open, onClose }) {
  const { user } = useAuth();
  const items = getSectionsForRole(user?.role);
  const { pathname } = useLocation();
  const activeSection = sectionOfPath(pathname);
  // Groups the user closed by hand; a group that holds the open page is always shown open.
  const [closed, setClosed] = useState([]);
  const toggleGroup = (label) => setClosed((c) => (c.includes(label) ? c.filter((l) => l !== label) : [...c, label]));
  const subLink = ({ isActive }) => ['sidebar__sublink', isActive && 'sidebar__sublink--active'].filter(Boolean).join(' ');

  return (
    <aside
      id="app-sidebar"
      className={['sidebar', open && 'sidebar--open'].filter(Boolean).join(' ')}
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

      <nav className="sidebar__nav">
        <ul className="sidebar__list">
          {items.map(({ key, label, path, icon: Icon }) => {
            const active = activeSection === key;
            // A tab with more than one page opens a sub-menu while you are inside it.
            const tree = active && getSectionPages(user?.role, key).length > 1 ? getSectionTree(user?.role, key) : null;
            return (
              <li key={key}>
                <NavLink
                  to={path}
                  title={label}
                  onClick={onClose}
                  className={['sidebar__link', active && 'sidebar__link--active'].filter(Boolean).join(' ')}
                >
                  <Icon size={20} aria-hidden="true" className="sidebar__icon" />
                  <span className="sidebar__label">{label}</span>
                </NavLink>
                {tree && (
                  <ul className="sidebar__sub">
                    {tree.map((node) => {
                      if (node.type === 'item') {
                        return (
                          <li key={node.item.key}>
                            <NavLink to={node.item.path} onClick={onClose} className={subLink}>{node.item.label}</NavLink>
                          </li>
                        );
                      }
                      const holdsPage = node.items.some((i) => pathname === i.path);
                      const open = holdsPage || !closed.includes(node.label);
                      return (
                        <li key={node.label}>
                          <button type="button" className="sidebar__group" aria-expanded={open} onClick={() => toggleGroup(node.label)}>
                            <span>{node.label}</span>
                            {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                          </button>
                          {open && (
                            <ul className="sidebar__sub sidebar__sub--nested">
                              {node.items.map((i) => (
                                <li key={i.key}><NavLink to={i.path} onClick={onClose} className={subLink}>{i.label}</NavLink></li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

    </aside>
  );
}
