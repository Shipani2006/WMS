/**
 * The menu of a main tab that has more than one page (WMS Trans: Setting, Masters, Reports, ...).
 * It is shown in the left sidebar in place of the 3 main tabs, and is built from config/menu.js:
 * entries with a `group` become a collapsible heading, the others are plain links.
 */
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { getSectionPages, getSectionTree, sectionOfPath } from '../../config/menu';
import { useAuth } from '../../context/AuthContext';
import './SectionMenu.css';

const linkClass = ({ isActive }) => ['section-menu__link', isActive && 'section-menu__link--active'].filter(Boolean).join(' ');

export default function SectionMenu({ onNavigate }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const section = sectionOfPath(pathname);
  // Groups the user closed by hand; a group that holds the open page always shows open.
  const [closed, setClosed] = useState([]);
  const toggle = (label) => setClosed((c) => (c.includes(label) ? c.filter((l) => l !== label) : [...c, label]));

  if (!section || getSectionPages(user?.role, section).length < 2) return null;
  const tree = getSectionTree(user?.role, section);

  return (
    <div className="section-menu">
      <ul className="section-menu__list">
        {tree.map((node) => {
          if (node.type === 'item') {
            return <li key={node.item.key}><NavLink to={node.item.path} onClick={onNavigate} className={linkClass}>{node.item.label}</NavLink></li>;
          }
          const open = node.items.some((i) => pathname === i.path) || !closed.includes(node.label);
          return (
            <li key={node.label}>
              <button type="button" className="section-menu__group" aria-expanded={open} onClick={() => toggle(node.label)}>
                <span>{node.label}</span>
                {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
              </button>
              {open && (
                <ul className="section-menu__list section-menu__list--nested">
                  {node.items.map((i) => <li key={i.key}><NavLink to={i.path} onClick={onNavigate} className={linkClass}>{i.label}</NavLink></li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
