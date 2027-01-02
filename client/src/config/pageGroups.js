/**
 * Which sidebar group a URL sits under, for the small label above a page title.
 *
 * This is a plain lookup with no imports on purpose. The page header is in the
 * ui-kit, and the pages import the ui-kit, so reading the real menu here would
 * close a circle (page -> ui-kit -> menu -> page). The keys are the path the
 * sidebar already uses, so they move together with it.
 */
const GROUP_BY_PATH = {
  '/wms-trans/setting': 'Setting',
  '/wms-trans/masters': 'Masters',
  '/wms-trans/reports': 'Reports',
  '/wms-trans/print/purchase': 'Print - Purchase',
  '/wms-trans/print/sales': 'Print - Sales',
  '/wms-trans/load-sheet': 'Load Sheet',
  '/wms-trans/van': 'Van',
  '/wms-trans/stock-available-for-sale': 'Stock Available For Sale',
};

/** The group label for a path, or '' for a page that sits outside these groups. */
export function groupOfPath(pathname = '') {
  const hit = Object.keys(GROUP_BY_PATH)
    .sort((a, b) => b.length - a.length) // longest first: /print/sales beats /print
    .find((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return hit ? GROUP_BY_PATH[hit] : '';
}

export default groupOfPath;
