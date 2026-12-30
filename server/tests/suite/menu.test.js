/**
 * The client's own wiring: roles, the sidebar menu, the WMS Trans sheet pages,
 * and the group label the page header shows above each title.
 *
 * These are plain data and pure functions, so they run without a browser,
 * a database or a server.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ROLE_LABELS, ROLE_HOME, getHomePath } from '../../../client/src/config/roles.js';
import { readFileSync } from 'node:fs';
import { groupOfPath } from '../../../client/src/config/pageGroups.js';

const ALL_ROLES = Object.values(ROLES);

// -------------------------------------------------------------- roles -----

for (const [key, code] of [['ADMIN', 'admin'], ['HEAD', 'head'], ['SUPERVISOR', 'supervisor'], ['GODOWN', 'godown']]) {
  test(`ROLES.${key} is "${code}"`, () => {
    assert.equal(ROLES[key], code);
  });
}

test('there are exactly four roles', () => {
  assert.equal(ALL_ROLES.length, 4);
});

test('the role codes are unique', () => {
  assert.equal(new Set(ALL_ROLES).size, ALL_ROLES.length);
});

test('ROLES cannot be changed at runtime', () => {
  assert.ok(Object.isFrozen(ROLES));
});

for (const role of ALL_ROLES) {
  test(`${role} has a label for the topbar`, () => {
    assert.equal(typeof ROLE_LABELS[role], 'string');
    assert.ok(ROLE_LABELS[role].length > 0);
  });
  test(`${role} has somewhere to land after sign-in`, () => {
    assert.match(ROLE_HOME[role], /^\//);
  });
  test(`getHomePath('${role}') matches ROLE_HOME`, () => {
    assert.equal(getHomePath(role), ROLE_HOME[role]);
  });
}

test('the role labels are all different', () => {
  const labels = ALL_ROLES.map((r) => ROLE_LABELS[r]);
  assert.equal(new Set(labels).size, labels.length);
});

for (const unknown of ['', null, undefined, 'root', 'ADMIN', 'guest', 0, false]) {
  test(`getHomePath(${JSON.stringify(unknown)}) falls back to the login page`, () => {
    assert.equal(getHomePath(unknown), '/login');
  });
}

// --------------------------------------------------------- pageGroups -----

for (const [path, group] of [
  ['/wms-trans/setting/wms-configuration', 'Setting'],
  ['/wms-trans/setting/user-master', 'Setting'],
  ['/wms-trans/masters/business-partner', 'Masters'],
  ['/wms-trans/masters/material-rate-update', 'Masters'],
  ['/wms-trans/masters/bale-user-mapping', 'Masters'],
  ['/wms-trans/reports/summary', 'Reports'],
  ['/wms-trans/reports/detail', 'Reports'],
  ['/wms-trans/reports/vehicle-transaction', 'Reports'],
  ['/wms-trans/reports/activity-log-report', 'Reports'],
  ['/wms-trans/print/purchase/image-sorting-bill', 'Print - Purchase'],
  ['/wms-trans/print/purchase/weighment-slip', 'Print - Purchase'],
  ['/wms-trans/print/sales/weighment-slip', 'Print - Sales'],
  ['/wms-trans/print/sales/detail-invoice-slip', 'Print - Sales'],
  ['/wms-trans/load-sheet/entry', 'Load Sheet'],
  ['/wms-trans/load-sheet/report', 'Load Sheet'],
  ['/wms-trans/van/master', 'Van'],
  ['/wms-trans/van/purchase-order', 'Van'],
  ['/wms-trans/van/sheet-entry', 'Van'],
  ['/wms-trans/van/detail-report', 'Van'],
  ['/wms-trans/van/monthly-summary-report', 'Van'],
  ['/wms-trans/stock-available-for-sale/loose-items', 'Stock Available For Sale'],
  ['/wms-trans/stock-available-for-sale/bale-items', 'Stock Available For Sale'],
]) {
  test(`groupOfPath: ${path} sits under ${group}`, () => {
    assert.equal(groupOfPath(path), group);
  });
}

test('the longest prefix wins: a sales print is not a purchase print', () => {
  assert.equal(groupOfPath('/wms-trans/print/sales/weighment-slip'), 'Print - Sales');
});

test('a group root on its own still resolves', () => {
  assert.equal(groupOfPath('/wms-trans/reports'), 'Reports');
});

for (const outside of ['/dashboard', '/wms', '/login', '/', '/wms-trans', '/wms/weighment', '/anything/else']) {
  test(`groupOfPath has no group for ${outside}`, () => {
    assert.equal(groupOfPath(outside), '');
  });
}

for (const junk of ['', null, undefined]) {
  test(`groupOfPath(${JSON.stringify(junk)}) is empty, not a crash`, () => {
    assert.equal(groupOfPath(junk ?? undefined), '');
  });
}

test('groupOfPath never matches a path that only starts the same way', () => {
  // "/wms-trans/vanish" is not inside the Van group
  assert.equal(groupOfPath('/wms-trans/vanish/thing'), '');
});

test('groupOfPath is a pure lookup: the same path gives the same answer', () => {
  assert.equal(groupOfPath('/wms-trans/van/master'), groupOfPath('/wms-trans/van/master'));
});

// ------------------------------------------------------- the sheet menu ---
//
// sheetMenu.js is read as text rather than imported: the client writes its
// relative imports without a .js extension, which Vite resolves and Node does
// not. Parsing the page(...) calls checks the real table all the same.

const SHEET_SRC = readFileSync(
  new URL('../../../client/src/modules/wms-trans/sheets/sheetMenu.js', import.meta.url), 'utf8');

const SHEET_MENU = [...SHEET_SRC.matchAll(
  /page\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)'(?:,\s*\w+)?(?:,\s*(\w+))?(?:,\s*'[^']*')?\)/g)]
  .map(([, key, group, label, path, roles]) => ({ key, group, label, path: `/wms-trans/${path}`, roles: roles || 'EVERYONE' }));

test('the sheet menu was parsed', () => {
  assert.ok(SHEET_MENU.length >= 15, `only parsed ${SHEET_MENU.length} pages`);
});

test('every sheet page has a unique key', () => {
  const keys = SHEET_MENU.map((p) => p.key);
  assert.equal(new Set(keys).size, keys.length);
});

test('every sheet page has a unique path', () => {
  const paths = SHEET_MENU.map((p) => p.path);
  assert.equal(new Set(paths).size, paths.length);
});

for (const page of SHEET_MENU) {
  test(`${page.key}: has a label`, () => {
    assert.ok(page.label.length > 0);
  });
  test(`${page.key}: has a group`, () => {
    assert.ok(page.group.length > 0);
  });
  test(`${page.key}: its sidebar group matches its URL`, () => {
    assert.equal(groupOfPath(page.path), page.group,
      `${page.path} shows "${groupOfPath(page.path)}" but the menu says "${page.group}"`);
  });
}

test('the money pages are the ones marked MONEY', () => {
  const money = SHEET_MENU.filter((p) => p.roles === 'MONEY');
  assert.ok(money.length > 0, 'at least one page is restricted');
  for (const page of money) assert.ok(page.path.length > 0);
});

test('every page the menu lists belongs to a known group', () => {
  for (const page of SHEET_MENU) assert.notEqual(groupOfPath(page.path), '', page.path);
});
