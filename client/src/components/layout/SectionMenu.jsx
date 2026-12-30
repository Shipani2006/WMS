/**
 * The menu of a main tab that has more than one page (WMS Trans: Setting, Masters, Reports, ...).
 * It is shown in the left sidebar in place of the 3 main tabs, and is built from config/menu.js:
 * entries with a `group` become a collapsible heading, the others are plain links.
 */
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { DEFAULT_ICON, GROUP_ICONS, ITEM_ICONS } from '../../config/menuIcons';
import { getSectionPages, getSectionTree, sectionOfPath } from '../../config/menu';
import { useAuth } from '../../context/AuthContext';
import './SectionMenu.css';

const Lead = ({ icon: Icon, label }) => (
  <span className="section-menu__lead"><Icon size={17} aria-hidden="true" className="section-menu__icon" /><span>{label}</span></span>
);
const itemIcon = (item) => ITEM_ICONS[item.key] || DEFAULT_ICON;
const linkClass = ({ isActive }) => ['section-menu__link', isActive && 'section-menu__link--active'].filter(Boolean).join(' ');

const holds = (node, pathname) => (node.type === 'item'
  ? pathname === node.item.path || pathname.startsWith(`${node.item.path}/`)
  : node.children.some((child) => holds(child, pathname)));

/** One level of the menu; a group opens to show the next level. */
function Level({ nodes, nested, onNavigate, pathname }) {
  // The one group of this level opened by hand, or null. Every group starts folded,
  // and opening one folds the one before it, so the menu never grows past the screen.
  const [opened, setOpened] = useState(null);
  const toggle = (label) => setOpened((o) => (o === label ? null : label));

  return (
    <ul className={['section-menu__list', nested && 'section-menu__list--nested'].filter(Boolean).join(' ')}>
      {nodes.map((node) => {
        if (node.type === 'item') {
          return <li key={node.item.key}><NavLink to={node.item.path} onClick={onNavigate} className={linkClass}><Lead icon={itemIcon(node.item)} label={node.item.label} /></NavLink></li>;
        }
        const open = opened === node.label;
        // A folded group still shows that the page you are on lives inside it.
        const groupClass = ['section-menu__group', holds(node, pathname) && 'section-menu__group--current'].filter(Boolean).join(' ');
        return (
          <li key={node.label}>
            <button type="button" className={groupClass} aria-expanded={open} onClick={() => toggle(node.label)}>
              <Lead icon={GROUP_ICONS[node.label] || DEFAULT_ICON} label={node.label} />
              {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            </button>
            {open && <Level nodes={node.children} nested onNavigate={onNavigate} pathname={pathname} />}
          </li>
        );
      })}
    </ul>
  );
}

export default function SectionMenu({ onNavigate }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const section = sectionOfPath(pathname);

  if (!section || getSectionPages(user?.role, section).length < 2) return null;

  return (
    <div className="section-menu">
      <Level nodes={getSectionTree(user?.role, section)} onNavigate={onNavigate} pathname={pathname} />
    </div>
  );
}
