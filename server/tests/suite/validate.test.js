/**
 * Input checks: server/src/utils/validate.js
 *
 * Every row below is one test, so a failure names the exact input that broke.
 * These need no database and no running server.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as v from '../../src/utils/validate.js';
import { AppError } from '../../src/utils/AppError.js';

/** Runs fn and returns the AppError it threw, or fails if it did not throw. */
const refused = (fn) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof AppError, 'expected an AppError');
    assert.equal(error.statusCode ?? error.status, 400, 'bad input is a 400');
    return error;
  }
  assert.fail('expected the input to be refused');
};

const iso = (daysFromNow) => new Date(Date.now() + daysFromNow * 864e5).toISOString().slice(0, 10);

// ---------------------------------------------------------------- str ------

for (const [input, expected] of [
  ['Bhosari', 'Bhosari'],
  ['  padded  ', 'padded'],
  ['', ''],
  [null, ''],
  [undefined, ''],
  ['   ', ''],
  [42, '42'],
  [0, '0'],
  ['TN 99 AB 1234', 'TN 99 AB 1234'],
  ['a', 'a'],
  ['O\'Brien & Sons', 'O\'Brien & Sons'],
  ['line one\nline two', 'line one\nline two'],
  ['tab\there', 'tab\there'],
  ['émigré', 'émigré'],
  ['100%', '100%'],
  ['a/b/c', 'a/b/c'],
  ['\tzero width\t', 'zero width'],
]) {
  test(`str: ${JSON.stringify(input)} -> ${JSON.stringify(expected)}`, () => {
    assert.equal(v.str(input, 100, 'Name'), expected);
  });
}

for (const input of ['<script>', 'a<b', 'a>b', '<', '>', 'name <tag>', '-->']) {
  test(`str refuses angle brackets: ${JSON.stringify(input)}`, () => {
    const error = refused(() => v.str(input, 100, 'Name'));
    assert.match(error.message, /cannot contain/);
  });
}

test('str refuses text longer than max', () => {
  const error = refused(() => v.str('x'.repeat(51), 50, 'Remarks'));
  assert.match(error.message, /too long \(most 50 characters\)/);
});

test('str accepts text exactly at max', () => {
  assert.equal(v.str('x'.repeat(50), 50, 'Remarks').length, 50);
});

test('str accepts one character under max', () => {
  assert.equal(v.str('x'.repeat(49), 50, 'Remarks').length, 49);
});

test('str trims before measuring the length', () => {
  assert.equal(v.str(`  ${'x'.repeat(50)}  `, 50, 'Remarks').length, 50);
});

test('str: required and empty is refused', () => {
  const error = refused(() => v.str('', 50, 'Vehicle number', { required: true }));
  assert.match(error.message, /Enter the Vehicle number/);
});

test('str: required and whitespace only is refused', () => {
  refused(() => v.str('   ', 50, 'Vehicle number', { required: true }));
});

test('str: required and null is refused', () => {
  refused(() => v.str(null, 50, 'Vehicle number', { required: true }));
});

test('str: not required and empty returns empty', () => {
  assert.equal(v.str('', 50, 'Remarks'), '');
});

test('str: a matching pattern passes', () => {
  assert.equal(v.str('2026-12-24', 10, 'Date', { pattern: /^\d{4}-\d{2}-\d{2}$/ }), '2026-12-24');
});

test('str: a failing pattern is refused with the given message', () => {
  const error = refused(() =>
    v.str('24/12/2026', 10, 'Date', { pattern: /^\d{4}-\d{2}-\d{2}$/, patternMessage: 'Date must be yyyy-mm-dd.' }));
  assert.equal(error.message, 'Date must be yyyy-mm-dd.');
});

test('str: a failing pattern falls back to a default message', () => {
  const error = refused(() => v.str('abc', 10, 'Code', { pattern: /^\d+$/ }));
  assert.match(error.message, /is not valid/);
});

test('str: the pattern is checked after trimming', () => {
  assert.equal(v.str('  123  ', 10, 'Code', { pattern: /^\d+$/ }), '123');
});

test('str: an empty optional value skips the pattern', () => {
  assert.equal(v.str('', 10, 'Code', { pattern: /^\d+$/ }), '');
});

// --------------------------------------------------------------- date ------

for (const good of ['2026-12-24', '2026-01-01', '2026-02-28', '2024-02-29', '2026-06-15', '2026-12-31']) {
  test(`date accepts ${good}`, () => {
    assert.equal(v.date(good, 'Order date', { yearsBack: 50, daysAhead: 5000 }), good);
  });
}

for (const bad of [
  '24-12-2026', '2026/12/24', '2026-13-01', '2026-00-10', '2026-12-32', '2026-02-30',
  '2025-02-29', '2026-04-31', 'yesterday', '2026-1-1', '20261224', '2026-12', 'abc', '2026-12-2x',
]) {
  test(`date refuses ${JSON.stringify(bad)}`, () => {
    refused(() => v.date(bad, 'Order date', { yearsBack: 50, daysAhead: 5000 }));
  });
}

test('date keeps only the first ten characters of a timestamp', () => {
  assert.equal(v.date('2026-12-24T18:30:00.000Z', 'Order date'), '2026-12-24');
});

test('date: required and empty is refused', () => {
  const error = refused(() => v.date('', 'Order date'));
  assert.match(error.message, /Select the Order date/);
});

test('date: required and null is refused', () => {
  refused(() => v.date(null, 'Order date'));
});

test('date: not required and empty returns null', () => {
  assert.equal(v.date('', 'Order date', { required: false }), null);
});

test('date: not required and null returns null', () => {
  assert.equal(v.date(null, 'Order date', { required: false }), null);
});

test('date refuses a date too far in the past', () => {
  const error = refused(() => v.date('1990-01-01', 'Order date', { yearsBack: 1 }));
  assert.match(error.message, /too far in the past/);
});

test('date refuses a date too far in the future', () => {
  const error = refused(() => v.date(iso(400), 'Order date', { daysAhead: 30 }));
  assert.match(error.message, /too far in the future/);
});

test('date accepts today', () => {
  assert.equal(v.date(iso(0), 'Order date'), iso(0));
});

test('date accepts yesterday', () => {
  assert.equal(v.date(iso(-1), 'Order date'), iso(-1));
});

test('date accepts a date inside the future window', () => {
  assert.equal(v.date(iso(10), 'Order date', { daysAhead: 30 }), iso(10));
});

// ------------------------------------------------------------- number ------

for (const [input, expected] of [
  [0, 0], [1, 1], ['1', 1], ['1.5', 1.5], [1.5, 1.5], ['0.01', 0.01],
  [999999, 999999], ['  42  ', 42], ['1e3', 1000], [0.1, 0.1], ['-0', -0],
]) {
  test(`number: ${JSON.stringify(input)} -> ${expected}`, () => {
    assert.equal(v.number(input, 'Quantity'), expected);
  });
}

for (const bad of ['', null, undefined, true, false, {}, [], 'abc', NaN, Infinity, -Infinity, '12kg', '1,000']) {
  test(`number refuses ${JSON.stringify(bad)}`, () => {
    refused(() => v.number(bad, 'Quantity'));
  });
}

test('number refuses below min', () => {
  const error = refused(() => v.number(-1, 'Quantity'));
  assert.match(error.message, /cannot be less than 0/);
});

test('number refuses above max', () => {
  const error = refused(() => v.number(1_000_001, 'Quantity'));
  assert.match(error.message, /cannot be more than/);
});

test('number accepts exactly min', () => {
  assert.equal(v.number(5, 'Quantity', { min: 5 }), 5);
});

test('number accepts exactly max', () => {
  assert.equal(v.number(10, 'Quantity', { max: 10 }), 10);
});

test('number refuses a fraction when a whole number is asked for', () => {
  const error = refused(() => v.number(1.5, 'Bales', { integer: true }));
  assert.match(error.message, /whole number/);
});

test('number accepts a whole number when integer is set', () => {
  assert.equal(v.number(7, 'Bales', { integer: true }), 7);
});

test('number accepts a custom range', () => {
  assert.equal(v.number(50, 'Percent', { min: 0, max: 100 }), 50);
});

test('number refuses outside a custom range', () => {
  refused(() => v.number(101, 'Percent', { min: 0, max: 100 }));
});

// -------------------------------------------------------------- month ------

for (const good of ['2026-01', '2026-12', '2026-09', '1999-06', '2030-10', '2026-11']) {
  test(`month accepts ${good}`, () => {
    assert.equal(v.month(good), good);
  });
}

for (const bad of ['2026-00', '2026-13', '2026-1', '26-01', '2026/01', '2026', '', null, undefined, 'Jan-2026', '2026-012']) {
  test(`month refuses ${JSON.stringify(bad)}`, () => {
    refused(() => v.month(bad));
  });
}

test('month uses the label in its message', () => {
  const error = refused(() => v.month('nope', 'Report month'));
  assert.match(error.message, /Report month/);
});

// --------------------------------------------------------- isRealDate ------

for (const good of ['2026-12-24', '2024-02-29', '2026-01-31', '2026-04-30', '2000-02-29']) {
  test(`isRealDate true for ${good}`, () => {
    assert.equal(v.isRealDate(good), true);
  });
}

for (const bad of [
  '2026-02-30', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-12-32',
  '24-12-2026', '', null, undefined, 'abc', '1900-02-29', '2026-1-1',
]) {
  test(`isRealDate false for ${JSON.stringify(bad)}`, () => {
    assert.equal(v.isRealDate(bad), false);
  });
}

// -------------------------------------------------------------- optId ------

for (const [input, expected] of [['', 0], [null, 0], [undefined, 0], ['1', 1], ['10', 10], ['999', 999], ['0', 0]]) {
  test(`optId: ${JSON.stringify(input)} -> ${expected}`, () => {
    assert.equal(v.optId(input), expected);
  });
}

for (const bad of ['-1', '1.5', 'abc', '1a', ' 1', '1 ', '12345678901', 'null', '0x10', '1e3']) {
  test(`optId refuses ${JSON.stringify(bad)}`, () => {
    refused(() => v.optId(bad));
  });
}

test('optId uses the label in its message', () => {
  const error = refused(() => v.optId('abc', 'Godown'));
  assert.match(error.message, /Godown is not valid/);
});

// ------------------------------------------------------- orderedRange ------

test('orderedRange allows From before To', () => {
  assert.doesNotThrow(() => v.orderedRange('2026-01-01', '2026-12-31'));
});

test('orderedRange allows From equal to To', () => {
  assert.doesNotThrow(() => v.orderedRange('2026-06-01', '2026-06-01'));
});

test('orderedRange refuses From after To', () => {
  const error = refused(() => v.orderedRange('2026-12-31', '2026-01-01'));
  assert.match(error.message, /From date must not be after To date/);
});

for (const [from, to] of [['', '2026-01-01'], ['2026-01-01', ''], ['', ''], [null, null], [null, '2026-01-01']]) {
  test(`orderedRange ignores a missing end: ${JSON.stringify([from, to])}`, () => {
    assert.doesNotThrow(() => v.orderedRange(from, to));
  });
}

// ------------------------------------------------------------- istNow ------

test('istNow is 5.5 hours ahead of UTC', () => {
  const drift = Math.abs(v.istNow().getTime() - (Date.now() + 5.5 * 3600e3));
  assert.ok(drift < 1000, `drift was ${drift}ms`);
});

test('istNow returns a Date', () => {
  assert.ok(v.istNow() instanceof Date);
});

test('istNow moves forward between two calls', () => {
  const first = v.istNow().getTime();
  const second = v.istNow().getTime();
  assert.ok(second >= first);
});
