/**
 * The check on what the dashboard API sends back.
 *
 * The page draws whatever this returns, so nothing from the server may be trusted
 * blindly: a field it stopped sending, a number that arrived as a string, a list
 * that came back null — any of those would crash the page at render, leaving a
 * blank screen and nothing to read. The answer is checked and shaped here, once,
 * and the page can then assume every field exists and every number is a number.
 *
 * It is kept in its own file, with nothing imported, so it can be tested on its own.
 */
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v) => (v === null || v === undefined ? '' : String(v));
const list = (v) => (Array.isArray(v) ? v : []);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** A day on the trend line. A row without a usable date cannot be plotted, so it is dropped. */
const trendRow = (r) => (isDate(r?.date) ? { date: r.date, kg: num(r.kg), bills: num(r.bills) } : null);

/**
 * Everything the page reads, with a safe value for anything missing or malformed.
 * `warnings` says what had to be made up — shown on the page rather than hidden,
 * because a dashboard quietly drawing zeros is worse than one that admits a gap.
 */
export function normalise(raw) {
  const warnings = [];
  const d = raw && typeof raw === 'object' ? raw : {};
  if (!raw || typeof raw !== 'object') warnings.push('The server sent no dashboard data.');

  const pair = (v, what) => {
    if (!v || typeof v !== 'object') { warnings.push(`${what} is missing.`); return { bills: 0, kg: 0 }; }
    return { bills: num(v.bills), kg: num(v.kg) };
  };

  const trend = list(d.trend).map(trendRow).filter(Boolean);
  if (list(d.trend).length !== trend.length) warnings.push('Some days of the trend had no usable date and were left out.');

  const asOf = isDate(d.asOf) ? d.asOf : new Date().toISOString().slice(0, 10);
  if (!isDate(d.asOf)) warnings.push('The as-on date was missing, so today is shown.');

  return {
    asOf,
    today: pair(d.today, 'Today'),
    month: pair(d.month, 'This month'),
    prevMonth: { ...pair(d.prevMonth, 'Last month'), days: num(d.prevMonth?.days) },
    trend,
    byLocation: list(d.byLocation).map((r) => ({ name: str(r?.name) || 'Unnamed', bills: num(r?.bills), kg: num(r?.kg) })).filter((r) => r.kg !== 0 || r.bills !== 0),
    byType: list(d.byType).map((r) => ({ name: str(r?.name) || 'Unnamed', bills: num(r?.bills), kg: num(r?.kg) })).filter((r) => r.kg > 0),
    recent: list(d.recent).map((r) => ({
      billNo: str(r?.billNo), billDate: str(r?.billDate), vehicleNo: str(r?.vehicleNo),
      pType: str(r?.pType), location: str(r?.location), partyName: str(r?.partyName),
      netWeight: num(r?.netWeight), status: str(r?.status),
    })).filter((r) => r.billNo),
    van: {
      openOrders: num(d.van?.openOrders), ordersThisMonth: num(d.van?.ordersThisMonth),
      draftSheets: num(d.van?.draftSheets), submittedSheets: num(d.van?.submittedSheets),
      // null is meaningful here: it says "not worked out", which is not the same as zero
      profit: d.van?.profit === null || d.van?.profit === undefined ? null : num(d.van.profit),
      kgs: num(d.van?.kgs),
    },
    partners: { vendors: num(d.partners?.vendors), customers: num(d.partners?.customers) },
    weightMismatches: list(d.weightMismatches).map((r) => ({
      billNo: str(r?.billNo), netWeight: num(r?.netWeight),
      itemsTotal: num(r?.itemsTotal), difference: num(r?.difference),
    })).filter((r) => r.billNo),
    warnings,
  };
}
