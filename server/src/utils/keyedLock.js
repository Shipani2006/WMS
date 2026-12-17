/**
 * One at a time for the same key, inside this server process (no database connection is held, so it cannot
 * run the pool out). Used where a "does it exist already?" check is followed by an insert and two people
 * pressing Save together would both pass the check.
 */
const tails = new Map();

export async function withKeyLock(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const mine = new Promise((resolve) => { release = resolve; });
  const tail = prev.then(() => mine);
  tails.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}
