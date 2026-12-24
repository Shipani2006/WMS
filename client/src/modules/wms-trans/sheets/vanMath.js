/** Van Sheet rules from the requirements document (FRD 10). Kept apart from the screen so they can be tested. */
export const DIESEL_PER_KM = 15;      // Diesel Expenses = kilometres x 15
export const MAINTENANCE_PER_KM = 4;  // Van Maintenance = kilometres x 4

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;

/** Diesel and maintenance worked out from the kilometres run (the user can still change them). */
export function kmExpenses(km) {
  const k = Math.max(0, num(km));
  return { diesel: r2(k * DIESEL_PER_KM), maintenance: r2(k * MAINTENANCE_PER_KM) };
}

/** Accepted quantity = the lower of the party and godown quantity (when Quantity Interchange is not ticked). */
export function acceptedQty(partyQty, godownQty) {
  const p = num(partyQty); const g = num(godownQty);
  if (p > 0 && g > 0) return Math.min(p, g);
  return g > 0 ? g : p > 0 ? p : 0;
}
