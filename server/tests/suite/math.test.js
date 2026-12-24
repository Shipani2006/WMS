/**
 * The arithmetic the bills and van sheets rest on:
 *   reconcile  - net weight must equal the sum of the material weights (FRD 1/3)
 *   vanMath    - diesel, maintenance and accepted quantity (FRD 10)
 *   format     - the dates and numbers the screens print
 *
 * No database and no running server.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, TOLERANCE_KG } from '../../src/modules/wms/reconcile.js';
import { kmExpenses, acceptedQty, DIESEL_PER_KM, MAINTENANCE_PER_KM } from '../../../client/src/modules/wms-trans/sheets/vanMath.js';
import { fmt, fmtDate, monthStart, num, today } from '../../../client/src/modules/wms-trans/sheets/format.js';

const items = (...weights) => weights.map((materialWeight) => ({ materialWeight }));

// ---------------------------------------------------------- reconcile -----

test('the tolerance is half a kilo', () => {
  assert.equal(TOLERANCE_KG, 0.5);
});

for (const [net, parts, label] of [
  [3070, [3070], 'one material, exact'],
  [5784, [5784], 'one material, exact'],
  [1000, [400, 600], 'two materials'],
  [1000, [250, 250, 250, 250], 'four materials'],
  [0, [0], 'an empty bill'],
  [0.5, [0.5], 'half a kilo'],
  [20000, [10000, 10000], 'a full lorry'],
  [999999.99, [999999.99], 'a very large bill'],
  [12.34, [12.34], 'two decimal places'],
  [100, [33.33, 33.33, 33.34], 'thirds that add back up'],
]) {
  test(`reconcile passes: ${label}`, () => {
    const r = reconcile(net, items(...parts));
    assert.equal(r.mismatch, false, `difference was ${r.difference}`);
    assert.equal(r.netWeight, Math.round(net * 100) / 100);
  });
}

for (const [net, parts, label] of [
  [3070, [3000], 'seventy kilos short'],
  [3070, [3140], 'seventy kilos over'],
  [1000, [400, 500], 'one material understated'],
  [0, [100], 'weight on an empty bill'],
  [100, [], 'no materials at all'],
  [1000, [1000.51], 'just past the tolerance'],
  [1000, [999.49], 'just under the tolerance'],
  [20000, [19000, 500], 'a lorry half missing'],
]) {
  test(`reconcile flags: ${label}`, () => {
    assert.equal(reconcile(net, items(...parts)).mismatch, true);
  });
}

for (const [net, part, label] of [
  [1000, 1000.5, 'exactly the tolerance over'],
  [1000, 999.5, 'exactly the tolerance under'],
  [1000, 1000.49, 'inside the tolerance over'],
  [1000, 999.51, 'inside the tolerance under'],
]) {
  test(`reconcile accepts ${label}`, () => {
    assert.equal(reconcile(net, items(part)).mismatch, false);
  });
}

test('reconcile reports the difference signed: over is positive', () => {
  assert.equal(reconcile(1000, items(1100)).difference, 100);
});

test('reconcile reports the difference signed: short is negative', () => {
  assert.equal(reconcile(1000, items(900)).difference, -100);
});

test('reconcile totals the materials', () => {
  assert.equal(reconcile(1000, items(300, 300, 400)).itemsTotal, 1000);
});

test('reconcile rounds the total to two decimals', () => {
  assert.equal(reconcile(1, items(0.333, 0.333, 0.334)).itemsTotal, 1);
});

test('reconcile defaults to no items', () => {
  assert.equal(reconcile(0).itemsTotal, 0);
});

for (const junk of [null, undefined, 'abc', NaN, {}, []]) {
  test(`reconcile treats ${JSON.stringify(junk)} as zero net`, () => {
    assert.equal(reconcile(junk, items(0)).netWeight, 0);
  });
}

for (const junk of [null, undefined, 'abc', NaN, {}]) {
  test(`reconcile treats a material weight of ${JSON.stringify(junk)} as zero`, () => {
    assert.equal(reconcile(0, items(junk)).itemsTotal, 0);
  });
}

test('reconcile reads numbers written as text', () => {
  assert.equal(reconcile('1000', items('400', '600')).mismatch, false);
});

// ------------------------------------------------------------ vanMath -----

test('diesel is fifteen rupees a kilometre', () => {
  assert.equal(DIESEL_PER_KM, 15);
});

test('maintenance is four rupees a kilometre', () => {
  assert.equal(MAINTENANCE_PER_KM, 4);
});

for (const km of [0, 1, 10, 25, 100, 150, 999, 1000, 12.5, 0.5]) {
  test(`kmExpenses(${km}): diesel is km x 15`, () => {
    assert.equal(kmExpenses(km).diesel, Math.round(km * 15 * 100) / 100);
  });
  test(`kmExpenses(${km}): maintenance is km x 4`, () => {
    assert.equal(kmExpenses(km).maintenance, Math.round(km * 4 * 100) / 100);
  });
}

for (const negative of [-1, -100, -0.5]) {
  test(`kmExpenses treats ${negative} km as zero`, () => {
    assert.deepEqual(kmExpenses(negative), { diesel: 0, maintenance: 0 });
  });
}

for (const junk of [null, undefined, 'abc', NaN, {}]) {
  test(`kmExpenses treats ${JSON.stringify(junk)} km as zero`, () => {
    assert.deepEqual(kmExpenses(junk), { diesel: 0, maintenance: 0 });
  });
}

test('kmExpenses reads kilometres written as text', () => {
  assert.deepEqual(kmExpenses('20'), { diesel: 300, maintenance: 80 });
});

for (const [party, godown, expected, label] of [
  [100, 90, 90, 'godown is lower'],
  [90, 100, 90, 'party is lower'],
  [100, 100, 100, 'both the same'],
  [0, 90, 90, 'party not weighed'],
  [100, 0, 100, 'godown not weighed'],
  [0, 0, 0, 'neither weighed'],
  [0.5, 0.25, 0.25, 'fractions'],
  [1, 1000000, 1, 'a huge godown figure'],
]) {
  test(`acceptedQty(${party}, ${godown}) is ${expected} (${label})`, () => {
    assert.equal(acceptedQty(party, godown), expected);
  });
}

for (const junk of [null, undefined, 'abc', NaN, {}]) {
  test(`acceptedQty treats ${JSON.stringify(junk)} as not weighed`, () => {
    assert.equal(acceptedQty(junk, 50), 50);
    assert.equal(acceptedQty(50, junk), 50);
  });
}

for (const negative of [-10, -0.5]) {
  test(`acceptedQty ignores a negative party quantity of ${negative}`, () => {
    assert.equal(acceptedQty(negative, 50), 50);
  });
}

// ------------------------------------------------------------- format -----

for (const [input, expected] of [
  ['2026-12-24', '24/12/2026'],
  ['2026-01-01', '01/01/2026'],
  ['2026-12-24T18:30:00.000Z', '24/12/2026'],
  ['', ''],
  [null, ''],
  [undefined, ''],
  ['1999-06-15', '15/06/1999'],
]) {
  test(`fmtDate(${JSON.stringify(input)}) is ${JSON.stringify(expected)}`, () => {
    assert.equal(fmtDate(input), expected);
  });
}

for (const [input, expected] of [
  [0, '0'],
  [1, '1'],
  [1000, '1,000'],
  [100000, '1,00,000'],
  [1000000, '10,00,000'],
  [1234.5, '1,234.5'],
  [1234.56, '1,234.56'],
  [3070, '3,070'],
  [5784, '5,784'],
  [13361, '13,361'],
]) {
  test(`fmt(${input}) is ${JSON.stringify(expected)} (Indian grouping)`, () => {
    assert.equal(fmt(input), expected);
  });
}

for (const junk of [null, undefined, 'abc', NaN, {}, []]) {
  test(`fmt treats ${JSON.stringify(junk)} as zero`, () => {
    assert.equal(fmt(junk), '0');
  });
}

for (const [input, expected] of [[0, 0], [1, 1], ['1', 1], ['1.5', 1.5], [-5, -5], ['', 0]]) {
  test(`num(${JSON.stringify(input)}) is ${expected}`, () => {
    assert.equal(num(input), expected);
  });
}

for (const junk of [null, undefined, 'abc', NaN, {}]) {
  test(`num treats ${JSON.stringify(junk)} as zero`, () => {
    assert.equal(num(junk), 0);
  });
}

test('today is a yyyy-mm-dd date', () => {
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('today is the Indian date, not the UTC one', () => {
  assert.equal(today(), new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
});

test('monthStart is the first of the month', () => {
  assert.match(monthStart(), /^\d{4}-\d{2}-01$/);
});

test('monthStart sits in the same month as today', () => {
  assert.equal(monthStart().slice(0, 7), today().slice(0, 7));
});

test('monthStart is not after today', () => {
  assert.ok(monthStart() <= today());
});
