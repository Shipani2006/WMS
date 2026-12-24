/**
 * Weight reconciliation (PRD FRD 1/3): the net weight of a bill (gross - tare) must equal the sum of its per-material weights.
 * A difference is flagged, never silently accepted.
 */
export const TOLERANCE_KG = 0.5;

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(v * 100) / 100;

export function reconcile(netWeight, items = []) {
  const net = r2(n(netWeight));
  const itemsTotal = r2(items.reduce((s, it) => s + n(it.materialWeight), 0));
  const difference = r2(itemsTotal - net);
  return { netWeight: net, itemsTotal, difference, mismatch: Math.abs(difference) > TOLERANCE_KG };
}
