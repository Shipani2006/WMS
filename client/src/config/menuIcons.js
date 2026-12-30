/**
 * Icons for the WMS Trans sidebar: one per group heading and one per page (matched by menu key).
 * Kept in its own file so config/menu.js and the page files do not change.
 */
import {
  KeyRound,
  Activity, ArrowRightLeft, BadgeIndianRupee, BarChart3, Boxes, ClipboardCheck, ClipboardList, Database, FileCheck2, FileSpreadsheet,
  FileText, Hash, Handshake, History, Image, Layers, Link2, ListChecks, Network, Package, PackageOpen, PieChart, Printer, Receipt,
  ReceiptText, RefreshCw, Repeat, Scale, Settings, ShoppingCart, SlidersHorizontal, Tags, Trash2, Truck, UserCheck, UserCog, Users,
} from 'lucide-react';

export const GROUP_ICONS = {
  Setting: Settings,
  Masters: Database,
  Reports: BarChart3,
  Print: Printer,
  Purchase: Printer,
  Sales: Printer,
  'Activity Log Report': BarChart3,
  Report: BarChart3, // the Report heading inside Van
  'Print - Purchase': Printer,
  'Print - Sales': Printer,
  'Load Sheet': ClipboardList,
  Van: Truck,
  'Stock Available For Sale': Boxes,
};

export const ITEM_ICONS = {
  'wms-configuration': SlidersHorizontal,
  'user-master': UserCog,
  'api-keys': KeyRound,
  'business-partner': Handshake,
  'material-rate-update': BadgeIndianRupee,
  refresh: RefreshCw,
  'update-bill-status': FileCheck2,
  'update-bill-no': Hash,
  'group-master': Layers,
  'group-item-mapping': Link2,
  'bale-user-mapping': Users,
  'net-entry-mapping': Network,
  'report-summary': PieChart,
  'report-detail': ListChecks,
  'report-vehicle-transaction': Truck,
  'report-stock': Package,
  'report-bale-conversion': Repeat,
  'report-partywise-purchase': ShoppingCart,
  'report-bale-transaction': ArrowRightLeft,
  'report-delete-bale': Trash2,
  'report-activity-log': Activity,
  'report-rate-activity': Activity,
  'print-purchase-image-sorting': Image,
  'print-purchase-blank-sorting': FileText,
  'print-purchase-weighment-slip': Scale,
  'print-purchase-invoice-slip': ReceiptText,
  'print-sales-weighment-slip': Scale,
  'print-sales-detail-invoice': Receipt,
  'load-sheet-entry': ClipboardCheck,
  'load-sheet-report': FileSpreadsheet,
  'van-purchase-order': ShoppingCart,
  'van-sheet-entry': ClipboardCheck,
  'van-detail-report': ListChecks,
  'van-monthly-report': History,
  'loose-items-report': PackageOpen,
  'bale-items-report': Tags,
};
export const DEFAULT_ICON = FileText;
