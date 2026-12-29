/**
 * The dashboard's data check, tested on its own:  node --test src/modules/dashboard/
 *
 * Every case here is a shape the server could send on a bad day. None of them may
 * throw, because a dashboard that throws shows a blank page with nothing to read.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalise } from './dashboardData.js';

test('a payload that is not there does not throw', () => {
  const r = normalise(null);
  assert.equal(r.today.kg, 0);
  assert.ok(r.warnings.length > 0, 'it should say so rather than show silent zeros');
});

test('an empty object still fills every field the page reads', () => {
  const r = normalise({});
  assert.ok(Array.isArray(r.trend) && Array.isArray(r.recent) && Array.isArray(r.byType));
  assert.equal(r.van.profit, null);
});

test('numbers that arrive as text become numbers', () => {
  const r = normalise({ month: { bills: '41', kg: '246400.5' } });
  assert.equal(r.month.bills, 41);
  assert.equal(r.month.kg, 246400.5);
});

test('a number that cannot be read becomes 0, never NaN', () => {
  const r = normalise({ month: { bills: 'abc', kg: NaN } });
  assert.equal(r.month.bills, 0);
  assert.equal(r.month.kg, 0);
});

test('a trend row without a usable date is left out, and said so', () => {
  const r = normalise({ trend: [{ date: '2026-12-29', kg: 5 }, { date: 'rubbish', kg: 9 }, null] });
  assert.equal(r.trend.length, 1);
  assert.ok(r.warnings.some((w) => /trend/i.test(w)));
});

test('a recent bill with no bill number is left out', () => {
  const r = normalise({ recent: [{ billNo: 'A/1', netWeight: '12.5' }, { netWeight: 3 }] });
  assert.equal(r.recent.length, 1);
  assert.equal(r.recent[0].netWeight, 12.5);
});

test('a slice of no weight is left out of the donut', () => {
  const r = normalise({ byType: [{ name: 'Purchase', kg: 10 }, { name: '', kg: 0 }] });
  assert.deepEqual(r.byType.map((x) => x.name), ['Purchase']);
});

test('a van profit of zero stays zero, and a missing one stays null', () => {
  assert.equal(normalise({ van: { profit: 0 } }).van.profit, 0, '0 is a figure, not a gap');
  assert.equal(normalise({ van: {} }).van.profit, null, 'null means not worked out');
});

test('a bad as-on date falls back to today, and says so', () => {
  const r = normalise({ asOf: 'not-a-date' });
  assert.match(r.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(r.warnings.some((w) => /as-on/i.test(w)));
});

test('a list that is not a list becomes an empty one', () => {
  const r = normalise({ recent: 'not a list', byLocation: {}, weightMismatches: 7 });
  assert.equal(r.recent.length + r.byLocation.length + r.weightMismatches.length, 0);
});
