/**
 * Runs the Zoho Books sale order pull on a timer.
 *
 * A plain interval rather than a cron dependency: the schedule is "every N
 * minutes", which needs nothing more. Runs never overlap, a failure is logged
 * and the timer carries on, and with no credentials the schedule never starts.
 */
import { env } from '../../config/env.js';
import * as service from './zoho.service.js';

let timer = null;
let running = false;

async function tick(trigger = 'schedule') {
  if (running) return; // the previous pull is still going; skip this turn
  running = true;
  try {
    const r = await service.sync({ trigger });
    console.log(`[zoho] Sale orders pulled: ${r.fetched} fetched, ${r.created} new, ${r.updated} updated, ${r.skipped} skipped.`);
  } catch (error) {
    console.error(`[zoho] Sale order pull failed: ${error.message}`);
  } finally {
    running = false;
  }
}

/** Start the schedule. Does nothing when Zoho is not configured or the interval is 0. */
export function startZohoSchedule() {
  const minutes = Number(env.zoho.syncMinutes) || 0;
  if (!service.isConfigured()) {
    console.log('[zoho] Not configured, so sale orders are not being pulled. Set ZOHO_CLIENT_ID and the rest in server/.env.');
    return null;
  }
  if (minutes <= 0) {
    console.log('[zoho] ZOHO_SYNC_MINUTES is 0, so the schedule is off; the Refresh endpoint still works.');
    return null;
  }
  console.log(`[zoho] Pulling sale orders every ${minutes} minute(s).`);
  // A first pull shortly after boot, so a restart does not wait a whole interval.
  setTimeout(() => tick('startup'), 10_000).unref?.();
  timer = setInterval(() => tick('schedule'), minutes * 60_000);
  timer.unref?.(); // never hold the process open on its own
  return timer;
}

export function stopZohoSchedule() {
  if (timer) clearInterval(timer);
  timer = null;
}
