/**
 * Dashboard: one call that returns the numbers shown on the home page.
 * Bills come from the same source as the Reports (imported bills + live WMS weighments).
 */
import { pool } from '../../config/db.js';
import { istNow } from '../../utils/validate.js';
import { ALL_BILLS } from './bill-report.service.js';
import * as van from '../wms/van.service.js';
import { TOLERANCE_KG } from '../wms/reconcile.js';
import { LOCATION_CODES } from '../wms/wms.service.js';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v) => Number(v) || 0;

export async function getDashboard({ locationId = 0 } = {}) {
  // a location user sees only their own location
  const SRC = locationId ? `(SELECT * FROM ${ALL_BILLS} WHERE b.location_id = ${Number(locationId)}) b` : ALL_BILLS;
  // today in India, whatever the server's own time zone is (bills are dated in IST)
  const ist = istNow();
  const now = new Date(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  const today = iso(now);
  const monthStart = iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const prevStart = iso(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  // same day-of-month last month, so the comparison is like for like
  const prevEnd = iso(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate())));
  const trendStart = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13));

  const [[day]] = await pool.query(`SELECT COUNT(*) AS bills, COALESCE(SUM(net_weight),0) AS kg FROM ${SRC} WHERE b.bill_date = ?`, [today]);
  const [[month]] = await pool.query(`SELECT COUNT(*) AS bills, COALESCE(SUM(net_weight),0) AS kg FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ?`, [monthStart, today]);
  const [[prev]] = await pool.query(`SELECT COUNT(*) AS bills, COUNT(DISTINCT b.bill_date) AS days, COALESCE(SUM(net_weight),0) AS kg FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ?`, [prevStart, prevEnd]);

  const [trendRows] = await pool.query(
    `SELECT DATE_FORMAT(b.bill_date,'%Y-%m-%d') AS d, COUNT(*) AS bills, COALESCE(SUM(b.net_weight),0) AS kg FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ? GROUP BY b.bill_date`,
    [trendStart, today]
  );
  const byDay = new Map(trendRows.map((r) => [r.d, r]));
  const trend = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    const r = byDay.get(d);
    trend.push({ date: d, bills: r ? num(r.bills) : 0, kg: r ? num(r.kg) : 0 });
  }

  const [locRows] = await pool.query(
    `SELECT COALESCE(l.name,'Other') AS name, COUNT(*) AS bills, COALESCE(SUM(b.net_weight),0) AS kg
       FROM ${SRC} LEFT JOIN wms_locations l ON l.id = b.location_id
      WHERE b.bill_date BETWEEN ? AND ? GROUP BY name ORDER BY kg DESC`, [monthStart, today]);
  const [typeRows] = await pool.query(
    `SELECT COALESCE(NULLIF(b.p_type,''),'Other') AS name, COUNT(*) AS bills, COALESCE(SUM(b.net_weight),0) AS kg
       FROM ${SRC} WHERE b.bill_date BETWEEN ? AND ? GROUP BY name ORDER BY kg DESC`, [monthStart, today]);
  const [recent] = await pool.query(
    `SELECT b.bill_no AS billNo, DATE_FORMAT(b.bill_date,'%Y-%m-%d') AS billDate, b.p_type AS pType, b.vehicle_no AS vehicleNo, b.party_name AS partyName,
            b.net_weight AS netWeight, b.status, COALESCE(l.name,'') AS location
       FROM ${SRC} LEFT JOIN wms_locations l ON l.id = b.location_id ORDER BY b.bill_date DESC, b.id DESC LIMIT 8`);

  // an order stays open however old it is; a location user counts only their own location
  const mine = locationId ? ` AND o.location_id = ${Number(locationId)}` : '';
  const [[orders]] = await pool.query(`SELECT SUM(o.status = 'open') AS open, SUM(o.created_at >= ?) AS total FROM wms_van_orders o WHERE 1 = 1${mine}`, [monthStart]);
  const [[sheets]] = await pool.query(`SELECT COUNT(*) AS draft FROM wms_van_sheets s JOIN wms_van_orders o ON o.id = s.order_id WHERE s.status = 'draft'${mine}`);
  const vanReport = await van.detailReport({ from: monthStart, to: today, locationId: Number(locationId) || 0 });
  const vanProfit = vanReport.reduce((s, r) => s + num(r.profit), 0);
  const vanKgs = vanReport.reduce((s, r) => s + num(r.kgs), 0);

  const [[partners]] = await pool.query("SELECT SUM(party_type='Vendor') AS vendors, SUM(party_type='Customer') AS customers FROM wms_business_partners WHERE status = 'Active'");

  // bills whose net weight is not the sum of their material weights (PRD: mismatches are surfaced on the dashboard)
  const [mismatch] = await pool.query(
    `SELECT w.bill_no AS billNo, w.material_weight AS netWeight, SUM(i.material_weight) AS itemsTotal
       FROM wms_weighments w JOIN wms_weighment_items i ON i.weighment_id = w.id
      ${locationId ? 'WHERE w.bill_no LIKE ?' : ''}
      GROUP BY w.id, w.bill_no, w.material_weight HAVING ABS(w.material_weight - SUM(i.material_weight)) > ? ORDER BY w.id DESC LIMIT 10`, [...(locationId ? [`${LOCATION_CODES[locationId]}/%`] : []), TOLERANCE_KG]);

  return {
    asOf: today,
    today: { bills: num(day.bills), kg: num(day.kg) },
    month: { bills: num(month.bills), kg: num(month.kg) },
    prevMonth: { bills: num(prev.bills), kg: num(prev.kg), days: num(prev.days) },
    trend,
    byLocation: locRows.map((r) => ({ name: r.name, bills: num(r.bills), kg: num(r.kg) })),
    byType: typeRows.map((r) => ({ name: r.name, bills: num(r.bills), kg: num(r.kg) })),
    recent: recent.map((r) => ({ ...r, netWeight: num(r.netWeight) })),
    van: { openOrders: num(orders.open), ordersThisMonth: num(orders.total), draftSheets: num(sheets.draft), submittedSheets: vanReport.length, profit: Math.round(vanProfit * 100) / 100, kgs: Math.round(vanKgs * 100) / 100 },
    partners: { vendors: num(partners.vendors), customers: num(partners.customers) },
    weightMismatches: mismatch.map((r) => ({ billNo: r.billNo, netWeight: num(r.netWeight), itemsTotal: num(r.itemsTotal), difference: Math.round((num(r.itemsTotal) - num(r.netWeight)) * 100) / 100 })),
  };
}
