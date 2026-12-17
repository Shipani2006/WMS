/**
 * Small input checks shared by the services. Each one throws AppError(…, 400) with a clear message,
 * so bad input is refused up front instead of being cut short silently or ending in a database error.
 */
import { AppError } from './AppError.js';

const bad = (msg) => new AppError(msg, 400);

/** Trimmed text, at most `max` characters. Over-long input is refused, never silently cut. */
export function str(value, max, label, { required = false, pattern = null, patternMessage = '' } = {}) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (!v) { if (required) throw bad(`Enter the ${label}.`); return ''; }
  if (v.length > max) throw bad(`${label} is too long (most ${max} characters).`);
  if (/[<>]/.test(v)) throw bad(`${label} cannot contain < or >.`);
  if (pattern && !pattern.test(v)) throw bad(patternMessage || `${label} is not valid.`);
  return v;
}

/** A real calendar date (YYYY-MM-DD) that is not absurdly old or far in the future. */
export function date(value, label, { required = true, yearsBack = 10, daysAhead = 366 } = {}) {
  if (value == null || value === '') { if (required) throw bad(`Select the ${label}.`); return null; }
  const v = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad(`${label} is not a valid date.`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw bad(`${label} is not a valid date.`);
  const now = Date.now();
  if (d.getTime() < now - yearsBack * 366 * 864e5) throw bad(`${label} is too far in the past.`);
  if (d.getTime() > now + daysAhead * 864e5) throw bad(`${label} is too far in the future.`);
  return v;
}

/** A finite number between min and max (inclusive). */
export function number(value, label, { min = 0, max = 1_000_000, integer = false } = {}) {
  if (value === '' || value == null || typeof value === 'boolean' || (typeof value === 'object')) throw bad(`${label} must be a number.`);
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${label} must be a number.`);
  if (n < min) throw bad(`${label} cannot be less than ${min}.`);
  if (n > max) throw bad(`${label} cannot be more than ${max.toLocaleString('en-IN')}.`);
  if (integer && !Number.isInteger(n)) throw bad(`${label} must be a whole number.`);
  return n;
}

/** Month as YYYY-MM. */
export function month(value, label = 'Month') {
  const v = String(value ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw bad(`${label} is not valid.`);
  return v;
}

/** True for a real calendar date written YYYY-MM-DD (2026-02-31 and 2026-13-45 are not). */
export function isRealDate(value) {
  const v = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Optional record id from a query string: empty = none (0); anything that is not a whole number is refused. */
export function optId(value, label = 'Location') {
  if (value === undefined || value === null || value === '') return 0;
  if (!/^\d{1,10}$/.test(String(value))) throw bad(`${label} is not valid.`);
  return Number(value);
}

/** Rejects From after To (both already checked as dates). */
export function orderedRange(from, to) {
  if (from && to && from > to) throw bad('From date must not be after To date.');
}

/** Today's date and clock in India (IST), whatever the server's own time zone is. */
export const istNow = () => new Date(Date.now() + 5.5 * 3600e3);
