/**
 * THE single list of app pages, grouped into the 3 sidebar tabs:
 *   Dashboard  - one overview of WMS and WMS Trans together
 *   WMS        - warehouse
 *   WMS Trans  - transport (all its pages show as a tab strip above the page)
 *
 * The sidebar, the tab strip and the routes are all built from this file, so adding a page
 * means adding ONE entry to MENU (plus its page component).
 *
 * Fields:
 *   key         unique id
 *   section     'dashboard' | 'wms' | 'trans'  (which sidebar tab it belongs to)
 *   label       text (sentence case)
 *   path        URL
 *   roles       which roles can see and open it
 *   component   page component rendered at `path`
 */
import { LayoutDashboard, Truck, Warehouse } from 'lucide-react';
import { ROLES } from './roles';

import OverviewPage from '../modules/overview/OverviewPage';
import DashboardPage from '../modules/dashboard/DashboardPage';
import TransportersPage from '../modules/transporters/TransportersPage';
import RequirementsPage from '../modules/requirements/RequirementsPage';
import AgentWorkflowPage from '../modules/agent-workflow/AgentWorkflowPage';
import SuccessRatePage from '../modules/success-rate/SuccessRatePage';
import AuditLogsPage from '../modules/audit-logs/AuditLogsPage';
import SettingsPage from '../modules/settings/SettingsPage';
import WmsPage from '../modules/wms/WmsPage';

const { ADMIN, MD, HEAD, SUPERVISOR, GODOWN } = ROLES;
const EVERYONE = [ADMIN, MD, HEAD, SUPERVISOR, GODOWN];

/** The 3 sidebar tabs, in order. */
export const SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'wms', label: 'WMS', icon: Warehouse },
  { key: 'trans', label: 'WMS Trans', icon: Truck },
];

export const MENU = [
  { key: 'overview', section: 'dashboard', label: 'Dashboard', path: '/dashboard', roles: EVERYONE, component: OverviewPage },

  { key: 'wms', section: 'wms', label: 'WMS', path: '/wms', roles: [ADMIN, HEAD, SUPERVISOR, GODOWN], component: WmsPage },

  { key: 'trans-overview', section: 'trans', label: 'Overview', path: '/trans-overview', roles: [ADMIN], component: DashboardPage },
  { key: 'transporters', section: 'trans', label: 'Transporters', path: '/transporters', roles: [ADMIN], component: TransportersPage },
  { key: 'requirements', section: 'trans', label: 'Requirements', path: '/requirements', roles: [ADMIN], component: RequirementsPage },
  { key: 'agent-workflow', section: 'trans', label: 'Agent workflow', path: '/agent-workflow', roles: [ADMIN, MD], component: AgentWorkflowPage },
  { key: 'success-rate', section: 'trans', label: 'Success rate', path: '/success-rate', roles: [ADMIN, MD], component: SuccessRatePage },
  { key: 'audit-logs', section: 'trans', label: 'Audit logs', path: '/audit-logs', roles: [ADMIN], component: AuditLogsPage },
  { key: 'settings', section: 'trans', label: 'Settings', path: '/settings', roles: [ADMIN], component: SettingsPage },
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

/** Which sidebar tab a URL belongs to ('' for pages outside the menu, e.g. a detail page). */
export function sectionOfPath(pathname) {
  const hit = MENU.find((item) => pathname === item.path || pathname.startsWith(`${item.path}/`));
  return hit?.section || '';
}
