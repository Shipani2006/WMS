/**
 * THE single list of app pages, grouped into the 3 sidebar tabs: Dashboard, WMS, WMS Trans.
 * The sidebar and the routes are both built from this file, so adding a page means adding
 * ONE entry to MENU (plus its page component).
 *
 * Fields: key, section ('dashboard' | 'wms' | 'trans'), group (optional sidebar heading),
 * subgroup (optional heading inside that group), label, path, roles, component.
 */
import { LayoutDashboard, Truck, Warehouse } from 'lucide-react';
import { ROLES } from './roles';

import DashboardPage from '../modules/dashboard/DashboardPage';
import WmsPage from '../modules/wms/WmsPage';
import BusinessPartnerPage from '../modules/wms-trans/pages/BusinessPartnerPage';
import MaterialRateUpdatePage from '../modules/wms-trans/pages/MaterialRateUpdatePage';
import RefreshPage from '../modules/wms-trans/pages/RefreshPage';
import UpdateBillStatusPage from '../modules/wms-trans/pages/UpdateBillStatusPage';
import UpdateBillNoPage from '../modules/wms-trans/pages/UpdateBillNoPage';
import SummaryReportPage from '../modules/wms-trans/pages/SummaryReportPage';
import DetailReportPage from '../modules/wms-trans/pages/DetailReportPage';
import VehicleTransactionPage from '../modules/wms-trans/pages/VehicleTransactionPage';
import StockReportPage from '../modules/wms-trans/pages/StockReportPage';
import BaleConversionReportPage from '../modules/wms-trans/pages/BaleConversionReportPage';
import BaleTransactionReportPage from '../modules/wms-trans/pages/BaleTransactionReportPage';
import PartyWisePurchaseReportPage from '../modules/wms-trans/pages/PartyWisePurchaseReportPage';
import DeleteBalePage from '../modules/wms-trans/pages/DeleteBalePage';
import ActivityLogReportPage from '../modules/wms-trans/pages/ActivityLogReportPage';
import RateActivityReportPage from '../modules/wms-trans/pages/RateActivityReportPage';
import NetEntryMappingPage from '../modules/wms-trans/pages/NetEntryMappingPage';
import BaleUserMappingPage from '../modules/wms-trans/pages/BaleUserMappingPage';
import GroupItemMappingPage from '../modules/wms-trans/pages/GroupItemMappingPage';
import GroupMasterPage from '../modules/wms-trans/pages/GroupMasterPage';
import ApiKeysPage from '../modules/wms-trans/pages/ApiKeysPage';
import ZohoPostingPage from '../modules/wms-trans/pages/ZohoPostingPage';
import UserMasterPage from '../modules/wms-trans/pages/UserMasterPage';
import WmsConfigurationPage from '../modules/wms-trans/pages/WmsConfigurationPage';
import { emptyTab } from '../modules/wms-trans/pages/EmptyTab';
import { SHEET_MENU } from '../modules/wms-trans/sheets/sheetMenu';

const EVERYONE = Object.values(ROLES);
/** Everyone but the godown person, who works only on the WMS (weighbridge) page. */
const OFFICE = EVERYONE.filter((r) => r !== ROLES.GODOWN);

/** The 3 sidebar tabs, in order. */
export const SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'wms', label: 'WMS', icon: Warehouse },
  { key: 'trans', label: 'WMS Trans', icon: Truck },
];

export const MENU = [
  { key: 'dashboard', section: 'dashboard', label: 'Dashboard', path: '/dashboard', roles: OFFICE, component: DashboardPage },
  { key: 'wms', section: 'wms', label: 'WMS', path: '/wms', roles: EVERYONE, component: WmsPage },

  // ---- WMS Trans: the tabs of the old WMS Trans app, built one at a time ----------------------
  // `group` puts an entry under a collapsible heading in the sidebar. Entries without a group are plain tabs.
  { key: 'wms-configuration', section: 'trans', group: 'Setting', label: 'WMS Configuration', path: '/wms-trans/setting/wms-configuration', roles: [ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR], component: WmsConfigurationPage },
  { key: 'user-master', section: 'trans', group: 'Setting', label: 'User Master', path: '/wms-trans/setting/user-master', roles: [ROLES.ADMIN, ROLES.HEAD], component: UserMasterPage },
  { key: 'api-keys', section: 'trans', group: 'Setting', label: 'API Keys', path: '/wms-trans/setting/api-keys', roles: [ROLES.ADMIN], component: ApiKeysPage },
  { key: 'zoho-posting', section: 'trans', group: 'Setting', label: 'Zoho Books Posting', path: '/wms-trans/setting/zoho-posting', roles: [ROLES.ADMIN], component: ZohoPostingPage },
  { key: 'business-partner', section: 'trans', group: 'Masters', label: 'Business Partner', path: '/wms-trans/masters/business-partner', roles: [ROLES.ADMIN, ROLES.HEAD], component: BusinessPartnerPage },
  { key: 'material-rate-update', section: 'trans', group: 'Masters', label: 'Material Rate Update', path: '/wms-trans/masters/material-rate-update', roles: [ROLES.ADMIN, ROLES.HEAD], component: MaterialRateUpdatePage },
  { key: 'refresh', section: 'trans', group: 'Masters', label: 'Refresh', path: '/wms-trans/masters/refresh', roles: [ROLES.ADMIN, ROLES.HEAD], component: RefreshPage },
  { key: 'update-bill-status', section: 'trans', group: 'Masters', label: 'Update Bill Status', path: '/wms-trans/masters/update-bill-status', roles: [ROLES.ADMIN, ROLES.HEAD], component: UpdateBillStatusPage },
  { key: 'update-bill-no', section: 'trans', group: 'Masters', label: 'Update Bill No', path: '/wms-trans/masters/update-bill-no', roles: [ROLES.ADMIN, ROLES.HEAD], component: UpdateBillNoPage },
  { key: 'group-master', section: 'trans', group: 'Masters', label: 'Group Master', path: '/wms-trans/masters/group-master', roles: EVERYONE, component: GroupMasterPage },
  { key: 'group-item-mapping', section: 'trans', group: 'Masters', label: 'Group Item Mapping', path: '/wms-trans/masters/group-item-mapping', roles: EVERYONE, component: GroupItemMappingPage },
  { key: 'bale-user-mapping', section: 'trans', group: 'Masters', label: 'Bale User Mapping', path: '/wms-trans/masters/bale-user-mapping', roles: EVERYONE, component: BaleUserMappingPage },
  { key: 'net-entry-mapping', section: 'trans', group: 'Masters', label: 'NetEntry Mapping', path: '/wms-trans/masters/net-entry-mapping', roles: EVERYONE, component: NetEntryMappingPage },
  { key: 'report-summary', section: 'trans', group: 'Reports', label: 'Summary', path: '/wms-trans/reports/summary', roles: EVERYONE, component: SummaryReportPage },
  { key: 'report-detail', section: 'trans', group: 'Reports', label: 'Detail', path: '/wms-trans/reports/detail', roles: EVERYONE, component: DetailReportPage },
  { key: 'report-vehicle-transaction', section: 'trans', group: 'Reports', label: 'Vehicle Transaction', path: '/wms-trans/reports/vehicle-transaction', roles: EVERYONE, component: VehicleTransactionPage },
  { key: 'report-stock', section: 'trans', group: 'Reports', label: 'Stock Report', path: '/wms-trans/reports/stock-report', roles: EVERYONE, component: StockReportPage },
  { key: 'report-bale-conversion', section: 'trans', group: 'Reports', label: 'Bale Conversion Report', path: '/wms-trans/reports/bale-conversion-report', roles: EVERYONE, component: BaleConversionReportPage },
  { key: 'report-partywise-purchase', section: 'trans', group: 'Reports', label: 'PartyWise Purchase Report', path: '/wms-trans/reports/partywise-purchase-report', roles: [ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR], component: PartyWisePurchaseReportPage },
  { key: 'report-bale-transaction', section: 'trans', group: 'Reports', label: 'Bale Transaction Report', path: '/wms-trans/reports/bale-transaction-report', roles: EVERYONE, component: BaleTransactionReportPage },
  { key: 'report-delete-bale', section: 'trans', group: 'Reports', label: 'Delete Bale', path: '/wms-trans/reports/delete-bale', roles: [ROLES.ADMIN, ROLES.HEAD], component: DeleteBalePage },
  { key: 'report-activity-log', section: 'trans', group: 'Reports', subgroup: 'Activity Log Report', label: 'Activity Report (Transactions)', path: '/wms-trans/reports/activity-log-report', roles: EVERYONE, component: ActivityLogReportPage },
  { key: 'report-rate-activity', section: 'trans', group: 'Reports', subgroup: 'Activity Log Report', label: 'Activity Report (Material Rate)', path: '/wms-trans/reports/material-rate-activity-report', roles: [ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR], component: RateActivityReportPage },
  ...SHEET_MENU, // Print, Load Sheet, Van, Stock Available For Sale (WMS developer)
// no WMS Trans page is for the godown person, whatever its own list says
].map((item) => (item.section === 'trans' ? { ...item, roles: item.roles.filter((r) => r !== ROLES.GODOWN) } : item));

/** Pages the given role may open. */
export function getMenuForRole(role) {
  return MENU.filter((item) => item.roles.includes(role));
}

/** Pages of one sidebar tab that the role may open. */
export function getSectionPages(role, section) {
  return getMenuForRole(role).filter((item) => item.section === section);
}

/**
 * The sub-menu of a sidebar tab: plain tabs and groups, in menu order.
 * [{ type: 'item', item } | { type: 'group', label, pages, children: [item | { type: 'subgroup', label, items }] }]
 */
export function getSectionTree(role, section) {
  const tree = [];
  for (const item of getSectionPages(role, section)) {
    if (!item.group) {
      tree.push({ type: 'item', item });
      continue;
    }
    // "Print - Purchase" is Purchase under Print, as in the old WMS Trans menu
    const [heading, printSide] = item.group.startsWith('Print - ') ? item.group.split(' - ') : [item.group];
    const subgroup = printSide || item.subgroup;
    let group = tree.find((n) => n.type === 'group' && n.label === heading);
    if (!group) {
      // `children` is what the sidebar draws - a mix of pages and subgroups.
      // `pages` stays flat, so asking whether the page you are on lives in this
      // group never has to walk the nesting.
      group = { type: 'group', label: heading, children: [], pages: [] };
      tree.push(group);
    }
    group.pages.push(item);

    // A second level. Without it a group like Van lists five pages side by side
    // and the two reports read as ordinary screens; `subgroup` folds them away
    // behind one more heading, so Van shows Report and opens it when asked.
    if (!subgroup) {
      group.children.push({ type: 'item', item });
      continue;
    }
    let sub = group.children.find((n) => n.type === 'subgroup' && n.label === subgroup);
    if (!sub) {
      sub = { type: 'subgroup', label: subgroup, items: [] };
      group.children.push(sub);
    }
    sub.items.push(item);
  }
  return tree;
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
