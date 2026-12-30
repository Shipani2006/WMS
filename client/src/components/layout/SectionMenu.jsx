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
const Chevron = ({ open }) => (open
  ? <ChevronDown size={16} aria-hidden="true" />
  : <ChevronRight size={16} aria-hidden="true" />);
const itemIcon = (item) => ITEM_ICONS[item.key] || DEFAULT_ICON;
const linkClass = ({ isActive }) => ['section-menu__link', isActive && 'section-menu__link--active'].filter(Boolean).join(' ');

export default function SectionMenu({ onNavigate }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const section = sectionOfPath(pathname);
  // The one group the user opened by hand, or null. Every group starts folded,
  // and opening one folds the one before it, so the menu never grows past the
  // screen and the pages on offer are always those of a single group.
  const [opened, setOpened] = useState(null);
  const toggle = (label) => setOpened((o) => (o === label ? null : label));
  // Subgroups fold on their own, one at a time, inside whichever group is open.
  const [openedSub, setOpenedSub] = useState(null);
  const toggleSub = (label) => setOpenedSub((o) => (o === label ? null : label));
  const isHere = (i) => pathname === i.path || pathname.startsWith(`${i.path}/`);
  const link = (i) => (
    <NavLink to={i.path} onClick={onNavigate} className={linkClass}><Lead icon={itemIcon(i)} label={i.label} /></NavLink>
  );

  if (!section || getSectionPages(user?.role, section).length < 2) return null;
  const tree = getSectionTree(user?.role, section);

  return (
    <div className="section-menu">
      <ul className="section-menu__list">
        {tree.map((node) => {
          if (node.type === 'item') {
            return <li key={node.item.key}><NavLink to={node.item.path} onClick={onNavigate} className={linkClass}><Lead icon={itemIcon(node.item)} label={node.item.label} /></NavLink></li>;
          }
          const open = opened === node.label;
          // A folded group still shows that the page you are on lives inside it.
          const current = node.pages.some(isHere);
          const groupClass = ['section-menu__group', current && 'section-menu__group--current'].filter(Boolean).join(' ');
          return (
            <li key={node.label}>
              <button type="button" className={groupClass} aria-expanded={open} onClick={() => toggle(node.label)}>
                <Lead icon={GROUP_ICONS[node.label] || DEFAULT_ICON} label={node.label} />
                <Chevron open={open} />
              </button>
              {open && (
                <ul className="section-menu__list section-menu__list--nested">
                  {node.children.map((child) => {
                    if (child.type === 'item') return <li key={child.item.key}>{link(child.item)}</li>;
                    const subOpen = openedSub === child.label;
                    const subCurrent = child.items.some(isHere);
                    const subClass = ['section-menu__group', 'section-menu__group--sub', subCurrent && 'section-menu__group--current'].filter(Boolean).join(' ');
                    return (
                      <li key={child.label}>
                        <button type="button" className={subClass} aria-expanded={subOpen} onClick={() => toggleSub(child.label)}>
                          <Lead icon={GROUP_ICONS[child.label] || DEFAULT_ICON} label={child.label} />
                          <Chevron open={subOpen} />
                        </button>
                        {subOpen && (
                          <ul className="section-menu__list section-menu__list--nested section-menu__list--deep">
                            {child.items.map((i) => <li key={i.key}>{link(i)}</li>)}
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
    </div>
  );
}
