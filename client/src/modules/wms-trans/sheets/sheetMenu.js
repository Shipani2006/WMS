/**
 * Sidebar entries of the WMS Trans screens built by the WMS developer: Load Sheet, Van and Stock Available For Sale.
 * config/menu.js spreads this list in, so adding a screen here never needs another edit of that shared file.
 */
import { ROLES } from '../../../config/roles';
import LoadSheetEntry from './LoadSheetEntry';
import LoadSheetReport from './LoadSheetReport';
import VanMaster from './VanMaster';
import VanPurchaseOrder from './VanPurchaseOrder';
import VanSheetEntry from './VanSheetEntry';
import { VanDetailReport, VanMonthlyReport } from './VanReports';
import { LooseItemsReport, BaleItemsReport } from './StockReports';
import { PurchaseImageSortingBill, PurchaseBlankSortingBill, PurchaseWeighmentSlip, PurchaseInvoiceSlip, SalesWeighmentSlip, SalesDetailInvoiceSlip } from './BillPrints';

const EVERYONE = Object.values(ROLES);
const MONEY = [ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR]; // profit / loss pages: not for the entry-only godown role
const page = (key, group, label, path, component, roles = EVERYONE, subgroup = undefined) =>
  ({ key, section: 'trans', group, subgroup, label, path: `/wms-trans/${path}`, roles, component });

export const SHEET_MENU = [
  page('print-purchase-image-sorting', 'Print - Purchase', 'Image Sorting Bill', 'print/purchase/image-sorting-bill', PurchaseImageSortingBill),
  page('print-purchase-blank-sorting', 'Print - Purchase', 'Blank Sorting Bill', 'print/purchase/blank-sorting-bill', PurchaseBlankSortingBill),
  page('print-purchase-weighment-slip', 'Print - Purchase', 'Weighment Slip', 'print/purchase/weighment-slip', PurchaseWeighmentSlip),
  page('print-purchase-invoice-slip', 'Print - Purchase', 'Invoice Slip', 'print/purchase/invoice-slip', PurchaseInvoiceSlip),
  page('print-sales-weighment-slip', 'Print - Sales', 'Weighment Slip', 'print/sales/weighment-slip', SalesWeighmentSlip),
  page('print-sales-detail-invoice', 'Print - Sales', 'Detail Invoice Slip', 'print/sales/detail-invoice-slip', SalesDetailInvoiceSlip),
  page('load-sheet-entry', 'Load Sheet', 'Entry Load Sheet', 'load-sheet/entry', LoadSheetEntry, MONEY),
  page('load-sheet-report', 'Load Sheet', 'Load Sheet Report', 'load-sheet/report', LoadSheetReport, MONEY),
  page('van-master', 'Van', 'Van Master', 'van/master', VanMaster, MONEY),
  page('van-purchase-order', 'Van', 'Van Purchase Order', 'van/purchase-order', VanPurchaseOrder),
  page('van-sheet-entry', 'Van', 'Van Sheet Entry', 'van/sheet-entry', VanSheetEntry, MONEY),
  // Van's two reports sit behind a Report heading of their own, so Van reads as
  // the three things you do (master, order, sheet) and one place you look. The
  // heading already says Report, so the names here do not repeat it - and the
  // short ones fit the sidebar, which the full names did not.
  page('van-detail-report', 'Van', 'Detail', 'van/detail-report', VanDetailReport, MONEY, 'Report'),
  page('van-monthly-report', 'Van', 'Monthly Summary', 'van/monthly-summary-report', VanMonthlyReport, MONEY, 'Report'),
  page('loose-items-report', 'Stock Available For Sale', 'Loose Items Report', 'stock-available-for-sale/loose-items', LooseItemsReport),
  page('bale-items-report', 'Stock Available For Sale', 'Bale Items Report', 'stock-available-for-sale/bale-items', BaleItemsReport),
];
