/**
 * Sales, conversions and deletions all change the stock of a location, so they take the same lock, one at a time.
 * Removing something that brought material in must not leave the stock below zero.
 */
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { stockReport } from '../wms-trans/bale-report.service.js';

export const stockLockName = (locationId) => `st:${locationId}`;

export async function withStockLock(locationId, fn) {
  const conn = await pool.getConnection();
  const name = stockLockName(locationId);
  let locked = false;
  try {
    const [[g]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [name]);
    if (!Number(g.ok)) throw new AppError('The system is busy. Try again.', 503);
    locked = true;
    return await fn(conn);
  } finally {
    if (locked) await conn.query('SELECT RELEASE_LOCK(?)', [name]).catch(() => {});
    conn.release();
  }
}

/** Refuses when taking these weights ([{ name, weight }]) out again would leave less than nothing. */
export async function assertCanRemove(locationId, lines, conn) {
  const need = new Map();
  for (const l of lines) need.set(l.name, (need.get(l.name) || 0) + Number(l.weight));
  const short = [];
  for (const [name, weight] of need) {
    if (weight <= 0) continue;
    const { items } = await stockReport({ locationId, material: name }, conn);
    const available = Math.round(items.reduce((a, x) => a + x.quantity, 0) * 100) / 100;
    if (weight > available + 0.001) short.push({ materialName: name, available, needed: Math.round(weight * 100) / 100 });
  }
  if (short.length) {
    throw new AppError(`Some of this stock is already used: ${short.map((s) => `${s.materialName} has ${s.available} kg left, this added ${s.needed} kg`).join('; ')}.`, 409, { shortage: short });
  }
}
