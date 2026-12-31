/**
 * Dashboard: one call that returns the numbers shown on the home page.
 * It follows the material: what came in (purchase), what went out (sales) and what is in the godowns now.
 * Bills come from the same source as the Reports (imported bills + live WMS weighments); stock from the Stock reports.
 */
import { pool } from '../../config/db.js';
import { date, istNow, optId, orderedRange } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';
import { ALL_BILLS } from './bill-report.service.js';
import * as van from '../wms/van.service.js';
import { looseReport, baleReport } from '../wms/stock.service.js';
import { TOLERANCE_KG } from '../wms/reconcile.js';
import { LOCATION_CODES } from '../wms/wms.service.js';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v) => Number(v) || 0;

const DAY = 864e5;
const at = (day) => new Date(`${day}T00:00:00Z`).getTime();
const shift = (day, n) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);

/** from / to: the period shown (default: this month up to today). locationId: one location, or 0 for all. */
export async function getDashboard(q = {}) {
  const locationId = optId(q.locationId) || 0;
  // today in India, whatever the server's own time zone is (bills are dated in IST)
  const ist = istNow();
  const today = iso(new Date(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const from = date(q.from, 'From date', { required: false }) || `${today.slice(0, 8)}01`;
  const to = date(q.to, 'To date', { required: false }) || today;
  orderedRange(from, to);
  const length = (at(to) - at(from)) / DAY + 1;
  if (length > 366) throw new AppError('Choose a period of one year or less.', 400);
  // compared with the same number of days just before
  const prevTo = shift(from, -1);
  const prevFrom = shift(from, -length);
  const SRC = locationId ? `(SELECT * FROM ${ALL_BILLS} WHERE b.location_id = ${locationId}) b` : ALL_BILLS;

  // 'Purchase ...' bills bring material in; 'Sales ...' bills and Delivery Chalans take it out
  const IN = "b.p_type LIKE 'Purchase%'";
  const OUT = "(b.p_type LIKE 'Sales%' OR b.p_type = 'Delivery Chalan')";
  const FLOW = `COALESCE(SUM(IF(${IN}, b.net_weight, 0)),0) AS inKg, COALESCE(SUM(${IN}),0) AS inBills,
                COALESCE(SUM(IF(${OUT}, b.net_weight, 0)),0) AS outKg, COALESCE(SUM(${OUT}),0) AS outBills`;
  const flow = (r) => ({ purchase: { kg: num(r?.inKg), bills: num(r?.inBills) }, sales: { kg: num(r?.outKg), bills: num(r?.outBills) } });
  const between = async (from, to) => (await pool.query(`SELECT ${FLOW}, COUNT(DISTINCT b.bill_date) AS days FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ?`, [from, to]))[0][0];

  const period = await between(from, to);
  const prev = await between(prevFrom, prevTo);

  // one bar pair per day; per month when the period is long
  const monthly = length > 62;
  const key = monthly ? "DATE_FORMAT(b.bill_date,'%Y-%m-01')" : "DATE_FORMAT(b.bill_date,'%Y-%m-%d')";
  const [trendRows] = await pool.query(`SELECT ${key} AS d, ${FLOW} FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ? GROUP BY d`, [from, to]);
  const byKey = new Map(trendRows.map((r) => [r.d, r]));
  const keys = [...new Set(Array.from({ length }, (_, i) => (monthly ? `${shift(from, i).slice(0, 8)}01` : shift(from, i))))];
  const trend = keys.map((d) => ({ date: d, purchaseKg: num(byKey.get(d)?.inKg), salesKg: num(byKey.get(d)?.outKg) }));

  // stock in hand, the same figures as the two Stock reports
  const stockFor = { asOf: to, locationIds: locationId || undefined };
  const loose = await looseReport(stockFor);
  const bale = await baleReport(stockFor);

  const [locRows] = await pool.query(
    `SELECT COALESCE(l.name,'Other') AS name, ${FLOW}
       FROM ${SRC} LEFT JOIN wms_locations l ON l.id = b.location_id
      WHERE b.bill_date BETWEEN ? AND ? GROUP BY name`, [from, to]);
  const places = new Map();
  const place = (name) => places.get(name) || places.set(name, { name, purchaseKg: 0, salesKg: 0, stockKg: 0 }).get(name);
  for (const r of locRows) Object.assign(place(r.name), { purchaseKg: num(r.inKg), salesKg: num(r.outKg) });
  for (const r of loose) place(r.location).stockKg += num(r.weight);
  for (const r of bale) place(r.location).stockKg += num(r.baleWeight);
  const sum = (rows, key) => Math.round(rows.reduce((s, r) => s + num(r[key]), 0) * 100) / 100;

  // the biggest five of each: materials in stock, suppliers and customers of the period
  const top = (rows) => rows.sort((a, b) => b.kg - a.kg).slice(0, 5);
  const materials = new Map();
  for (const r of [...loose, ...bale]) materials.set(r.materialName, (materials.get(r.materialName) || 0) + num(r.weight ?? r.baleWeight));
  const topParties = async (side) => (await pool.query(
    `SELECT b.party_name AS name, SUM(b.net_weight) AS kg FROM ${SRC}
      WHERE b.bill_date BETWEEN ? AND ? AND ${side} AND b.party_name <> '' GROUP BY b.party_name ORDER BY kg DESC LIMIT 5`, [from, to]))[0].map((r) => ({ name: r.name, kg: num(r.kg) }));
  const topSuppliers = await topParties(IN);
  const topCustomers = await topParties(OUT);

  // an order stays open however old it is; a location user counts only their own location
  const mine = locationId ? ` AND o.location_id = ${Number(locationId)}` : '';
  const [[orders]] = await pool.query(`SELECT SUM(o.status = 'open') AS open, SUM(DATE(CONVERT_TZ(o.created_at, '+00:00', '+05:30')) BETWEEN ? AND ?) AS total FROM wms_van_orders o WHERE 1 = 1${mine}`, [from, to]);
  const [[sheets]] = await pool.query(`SELECT COUNT(*) AS draft FROM wms_van_sheets s JOIN wms_van_orders o ON o.id = s.order_id WHERE s.status = 'draft'${mine}`);
  const vanReport = await van.detailReport({ from, to, locationId });
  const vanProfit = vanReport.reduce((s, r) => s + num(r.profit), 0);
  const vanKgs = vanReport.reduce((s, r) => s + num(r.kgs), 0);

  // bills whose net weight is not the sum of their material weights (PRD: mismatches are surfaced on the dashboard)
  const [mismatch] = await pool.query(
    `SELECT w.bill_no AS billNo, w.material_weight AS netWeight, SUM(i.material_weight) AS itemsTotal
       FROM wms_weighments w JOIN wms_weighment_items i ON i.weighment_id = w.id
      WHERE DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30')) BETWEEN ? AND ?${locationId ? ' AND w.bill_no LIKE ?' : ''}
      GROUP BY w.id, w.bill_no, w.material_weight HAVING ABS(w.material_weight - SUM(i.material_weight)) > ? ORDER BY w.id DESC LIMIT 10`, [from, to, ...(locationId ? [`${LOCATION_CODES[locationId]}/%`] : []), TOLERANCE_KG]);

  return {
    from,
    to,
    period: flow(period),
    previous: { ...flow(prev), days: num(prev.days) },
    stock: { looseKg: sum(loose, 'weight'), baleKg: sum(bale, 'baleWeight') },
    topStock: top([...materials].map(([name, kg]) => ({ name, kg: Math.round(kg * 100) / 100 }))),
    topSuppliers,
    topCustomers,
    trend,
    byLocation: [...places.values()].sort((a, b) => b.stockKg - a.stockKg || b.purchaseKg - a.purchaseKg),
    van: { openOrders: num(orders.open), ordersThisMonth: num(orders.total), draftSheets: num(sheets.draft), submittedSheets: vanReport.length, profit: Math.round(vanProfit * 100) / 100, kgs: Math.round(vanKgs * 100) / 100 },
    weightMismatches: mismatch.map((r) => ({ billNo: r.billNo, netWeight: num(r.netWeight), itemsTotal: num(r.itemsTotal), difference: Math.round((num(r.itemsTotal) - num(r.netWeight)) * 100) / 100 })),
  };
}
