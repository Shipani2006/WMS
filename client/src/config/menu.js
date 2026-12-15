/**
 * THE single list of app pages, grouped into the 3 sidebar tabs: Dashboard, WMS, WMS Trans.
 * The sidebar and the routes are both built from this file, so adding a page means adding
 * ONE entry to MENU (plus its page component).
 *
 * Fields: key, section ('dashboard' | 'wms' | 'trans'), label, path, roles, component.
 */
import { LayoutDashboard, Truck, Warehouse } from 'lucide-react';
import { ROLES } from './roles';

import DashboardPage from '../modules/dashboard/DashboardPage';
import WmsPage from '../modules/wms/WmsPage';
import WmsTransPage from '../modules/wms-trans/WmsTransPage';

const EVERYONE = Object.values(ROLES);

/** The 3 sidebar tabs, in order. */
export const SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'wms', label: 'WMS', icon: Warehouse },
  { key: 'trans', label: 'WMS Trans', icon: Truck },
];

export const MENU = [
  { key: 'dashboard', section: 'dashboard', label: 'Dashboard', path: '/dashboard', roles: EVERYONE, component: DashboardPage },
  { key: 'wms', section: 'wms', label: 'WMS', path: '/wms', roles: EVERYONE, component: WmsPage },
  { key: 'wms-trans', section: 'trans', label: 'WMS Trans', path: '/wms-trans', roles: EVERYONE, component: WmsTransPage },
];

/** Pages the given role may open. */
export function getMenuForRole(role) {
  return MENU.filter((item) => item.roles.includes(role));
}

/** Pages of one sidebar tab that the role may open. */
export function getSectionPages(role, section) {
  return getMenuForRole(role).filter((item) => item.section === section);
}

/** Sidebar tabs the role can use, each pointing at its first page. */
export function getSectionsForRole(role) {
  return SECTIONS.map((s) => ({ ...s, path: getSectionPages(role, s.key)[0]?.path })).filter((s) => s.path);
}

/** Which sidebar tab a URL belongs to ('' for pages outside the menu). */
export function sectionOfPath(pathname) {
  const hit = MENU.find((item) => pathname === item.path || pathname.startsWith(`${item.path}/`));
  return hit?.section || '';
}
