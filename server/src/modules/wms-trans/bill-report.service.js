/**
 * WMS Trans > Reports: bill-level reports (Summary, Detail, Vehicle Transaction).
 * Bills come from two places, shown together:
 *   - wms_trans_bills: the old bills imported from the previous system, and
 *   - wms_weighments: the bills saved on the WMS side, live (so a new WMS bill shows here straight away).
 * A WMS bill whose number is already in wms_trans_bills is not shown twice.
 */
import { pool } from '../../config/db.js';
import ExcelJS from 'exceljs';
import { isRealDate, optId } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';

const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isDate = (v) => isRealDate(v);
const like = (v) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const MAX_ROWS = 20000;

// Bill-number prefix -> wms_locations.id (same map as database/import-bills.js)
export const LOCATION_BY_PREFIX = `CASE SUBSTRING(w.bill_no, 1, 2) WHEN 'CH' THEN 1 WHEN 'MV' THEN 2 WHEN 'KD' THEN 3 WHEN 'PD' THEN 4 WHEN 'CO' THEN 5 WHEN 'HA' THEN 6
  WHEN 'TJ' THEN 7 WHEN 'DA' THEN 8 WHEN 'WG' THEN 9 WHEN 'BH' THEN 10 WHEN 'HY' THEN 11 ELSE NULL END`;

/** Every bill, in the shape of wms_trans_bills: the imported ones plus the live WMS weighments. */
export const ALL_BILLS = `(
  SELECT id, bill_no, location_id, bill_date, p_type, vehicle_no, party_name, load_weight, empty_weight, net_weight, status FROM wms_trans_bills
  UNION ALL
  SELECT w.id + 1000000000, w.bill_no, ${LOCATION_BY_PREFIX}, DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30')),
         IF(w.transaction_type = 'Sales', 'Delivery Chalan', CONCAT(w.transaction_type, ' ', w.location_type)),
         w.vehicle_number, COALESCE(w.party_name, ''), w.gross_weight, w.tare_weight, w.material_weight, 'Closed'
    FROM wms_weighments w
   WHERE w.bill_no IS NOT NULL AND w.bill_no NOT IN (SELECT bill_no FROM wms_trans_bills)
) b`;

/** Bills of a date range, optionally of one location / bill no / vehicle. Dates are required. */
export async function listBills(q) {
  const from = text(q.from, 10); const to = text(q.to, 10);
  if (!isDate(from) || !isDate(to)) throw new AppError('Choose the From date and To Date.', 400);
  if (from > to) throw new AppError('From date must not be after To Date.', 400);
  const where = ['b.bill_date BETWEEN ? AND ?']; const args = [from, to];
  const loc = optId(q.locationId); if (loc) { where.push('b.location_id = ?'); args.push(loc); }
  const billNo = text(q.billNo, 40); if (billNo) { where.push('b.bill_no LIKE ?'); args.push(like(billNo)); }
  const vehicleNo = text(q.vehicleNo, 30); if (vehicleNo) { where.push("REPLACE(b.vehicle_no,' ','') LIKE ?"); args.push(like(vehicleNo.replace(/\s+/g, ''))); }
  const [rows] = await pool.query(
    `SELECT b.id, b.bill_no AS billNo, DATE_FORMAT(b.bill_date,'%Y-%m-%d') AS billDate, b.p_type AS pType, b.vehicle_no AS vehicleNo, b.party_name AS partyName,
            b.load_weight AS loadWeight, b.empty_weight AS emptyWeight, b.net_weight AS netWeight, b.status, COALESCE(l.name,'') AS location
       FROM ${ALL_BILLS} LEFT JOIN wms_locations l ON l.id = b.location_id
      WHERE ${where.join(' AND ')} ORDER BY b.bill_date, b.p_type, b.bill_no LIMIT ${MAX_ROWS + 1}`,
    args
  );
  const truncated = rows.length > MAX_ROWS;
  const items = (truncated ? rows.slice(0, MAX_ROWS) : rows).map((r) => ({ ...r, loadWeight: Number(r.loadWeight), emptyWeight: Number(r.emptyWeight), netWeight: Number(r.netWeight) }));
  return { items, truncated };
}

const ddmmyyyy = (iso) => iso.split('-').reverse().join('.');

/**
 * The Vehicle Transaction download: one sheet per date (named dd.mm.yyyy) with the columns of the old report.
 * In Time / Out Time are not recorded yet, so they stay empty.
 */
export async function vehicleTransactionWorkbook(q) {
  const { items, truncated } = await listBills(q);
  if (truncated) throw new AppError('Too many bills. Choose fewer dates or one location.', 400);
  if (!items.length) throw new AppError('No bills found for these filters.', 404);
  const wb = new ExcelJS.Workbook();
  const byDate = new Map();
  for (const r of items) { if (!byDate.has(r.billDate)) byDate.set(r.billDate, []); byDate.get(r.billDate).push(r); }
  for (const [date, rows] of byDate) {
    const ws = wb.addWorksheet(ddmmyyyy(date));
    ws.columns = [
      { header: 'sno', key: 'sno', width: 8 }, { header: 'BillNo', key: 'billNo', width: 20 }, { header: 'VendorName', key: 'party', width: 38 },
      { header: 'InvoiceDate', key: 'date', width: 14 }, { header: 'VehicleNumber', key: 'vehicle', width: 18 }, { header: 'In Time', key: 'inTime', width: 12 },
      { header: 'Out Time', key: 'outTime', width: 12 }, { header: 'GrossWeight', key: 'gross', width: 13 }, { header: 'TARWeight', key: 'tare', width: 13 }, { header: 'NetWeight', key: 'net', width: 13 },
    ];
    ws.getRow(1).font = { bold: true };
    rows.forEach((r, i) => ws.addRow({ sno: i + 1, billNo: r.billNo, party: r.partyName, date: ddmmyyyy(r.billDate).replace(/\./g, '/'), vehicle: r.vehicleNo, inTime: '', outTime: '', gross: r.loadWeight, tare: r.emptyWeight, net: r.netWeight }));
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), name: `Vehicle Transcation${ddmmyyyy(q.to)}.xlsx` };
}

/**
 * The weighing legs behind one bill (the old Detail report): Sno, party, load type, gross, tare, net.
 * Bills made in the WMS tab keep their material lines, so they have legs; the imported old bills only
 * have totals, so for them `legs` is empty and `hasLegs` is false.
 */
export async function billLegs(billNo) {
  const no = text(billNo, 40);
  if (!no) throw new AppError('Bill number is required.', 400);
  const [[bill]] = await pool.query(
    `SELECT b.bill_no AS billNo, DATE_FORMAT(b.bill_date,'%Y-%m-%d') AS billDate, b.p_type AS pType, b.vehicle_no AS vehicleNo, b.party_name AS partyName,
            b.load_weight AS loadWeight, b.empty_weight AS emptyWeight, b.net_weight AS netWeight, COALESCE(l.name,'') AS location
       FROM ${ALL_BILLS} LEFT JOIN wms_locations l ON l.id = b.location_id WHERE b.bill_no = ? LIMIT 1`,
    [no]
  );
  if (!bill) throw new AppError('Bill not found.', 404);
  const [items] = await pool.query(
    `SELECT i.material_name AS materialName, i.gross_weight AS gross, i.material_weight AS net, w.direction, w.party_name AS partyName
       FROM wms_weighments w JOIN wms_weighment_items i ON i.weighment_id = w.id WHERE w.bill_no = ? ORDER BY i.id`,
    [no]
  );
  // The bill has one gross / tare pair, so the materials are weighed one after another: each leg starts at the
  // weight the one before it ended on, and the last leg ends on the bill's tare. A net entry has no gross / tare.
  let left = Number(bill.loadWeight);
  const legs = items.map((r, i) => {
    const net = Number(r.net);
    const gross = left > 0 ? left : 0;
    const tare = left > 0 ? Math.round((gross - net) * 100) / 100 : 0;
    left = tare;
    return { sno: i + 1, supplier: r.partyName || bill.partyName, material: r.materialName, loadType: 'Load', gross, tare, net };
  });
  return { bill: { ...bill, loadWeight: Number(bill.loadWeight), emptyWeight: Number(bill.emptyWeight), netWeight: Number(bill.netWeight) }, legs, hasLegs: legs.length > 0 };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMonthYear = (iso) => `${iso.slice(8)} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** The Summary download, with the heading and columns of the old "Summary Report" workbook. */
export async function summaryWorkbook(q) {
  const { items, truncated } = await listBills(q);
  if (truncated) throw new AppError('Too many bills. Choose fewer dates or one location.', 400);
  if (!items.length) throw new AppError('No bills found for these filters.', 404);

  // when each WMS bill was made; the imported old bills only have their date
  const [made] = await pool.query('SELECT bill_no AS billNo, created_at AS at FROM wms_weighments WHERE bill_no IN (?)', [items.map((r) => r.billNo)]);
  const madeAt = new Map(made.map((r) => [r.billNo, new Date(r.at.getTime() + 330 * 60000)])); // Excel shows India time
  const branches = [...new Set(items.map((r) => r.location))];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Summary Report');
  ws.addRow(['Summary Report']);
  ws.addRow(['Company Name', '', 'CLARITAS RECYCLERS PRIVATE LIMITED', '', '', '', '', `${dayMonthYear(q.from)}-${dayMonthYear(q.to)}`]);
  ws.addRow(['Branch Name', '', optId(q.locationId) ? branches[0] : 'All']);
  ws.addRow(['Sno', 'WtNo', 'CreationDate', 'PType', 'Reference', 'VechileNo', 'Load', 'Empty', 'Netweight', 'Weighttype', 'WeightDate', 'TranscationType', 'Status']);
  [1, 4].forEach((n) => { ws.getRow(n).font = { bold: true }; });
  [8, 20, 18, 18, 38, 16, 10, 10, 12, 12, 14, 16, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  // numbered within each date and bill type, as on the Summary screen (the rows are already in that order)
  let group = ''; let sno = 0;
  for (const r of items) {
    const key = `${r.billDate}|${r.pType}`;
    if (key !== group) { group = key; sno = 0; }
    sno += 1;
    const kind = r.pType.startsWith('Purchase') ? 'Purchase' : r.pType.startsWith('Delivery') ? 'Delivery' : 'Sales';
    const row = ws.addRow([sno, r.billNo, madeAt.get(r.billNo) || new Date(`${r.billDate}T00:00:00Z`), r.pType, r.partyName, r.vehicleNo,
      r.loadWeight, r.emptyWeight, r.netWeight, kind === 'Purchase' ? 'In' : 'Out',
      `${MONTHS[Number(r.billDate.slice(5, 7)) - 1]} ${String(Number(r.billDate.slice(8))).padStart(2)} ${r.billDate.slice(0, 4)}`, kind, r.status]);
    row.getCell(3).numFmt = 'dd-mm-yyyy hh:mm';
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), name: `Summary${ddmmyyyy(q.to)}.xlsx` };
}
