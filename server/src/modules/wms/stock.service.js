/** WMS Trans > Stock Available For Sale: loose items and bale items reports. Owned by the WMS developer. */
import { AppError } from '../../utils/AppError.js';
import { isRealDate, istNow } from '../../utils/validate.js';
import { pool } from '../../config/db.js';

const isDate = (v) => isRealDate(v);
/** A date filter that was typed but is not a real date is refused (400) instead of being ignored. */
const checkDate = (v, label) => { if (v !== undefined && v !== null && v !== '' && !isDate(v)) throw new AppError(`${label} is not a valid date.`, 400); };
const ids = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(Number).filter((x) => Number.isInteger(x) && x > 0);

/** The bale materials of the old system, in its order. */
export const BALE_MATERIALS = [
  '1100-LOCAL BOX BALE', '5100-COLOUR RECORD /SIZE BALE', '2100-TW BALE', '3100-OLD NEWSPAPER BALE', '3200-MAGAZINE BALE', '7100-RAFFIA BALE',
  '8100-NO 1 JELLY BALE', '8300-DUPLEX BALE', '6100-SACK KRAFT BALE', '4100-NOTE BOOK BALE', '1200-CORE BALE', '1600-ONE SIDE BOX BALE',
  '2200-PW BALE', '2300-NW BALE', '2400-UW BALE', '8200-SCAN BOARD BALE', '1300-HM BALE', '1400-MOISTURE BALE', '1500-CB BALE',
  '2500-TEXTBOOK BALE', '7200-MLP BALE',
];

export async function getOptions() {
  const [locations] = await pool.query('SELECT id, name FROM wms_locations ORDER BY id');
  const [groups] = await pool.query('SELECT id, name FROM wms_groups ORDER BY id');
  const [items] = await pool.query(
    `SELECT i.id, i.name, gi.group_id AS groupId FROM wms_items i LEFT JOIN wms_group_items gi ON gi.item_id = i.id ORDER BY i.name`
  );
  return { locations, groups, items, baleMaterials: BALE_MATERIALS };
}

export async function looseReport({ asOf, locationIds, groupIds, itemIds, db = pool } = {}) {
  checkDate(asOf, 'As-on date');
  const date = isDate(asOf) ? asOf : istNow().toISOString().slice(0, 10);
  const where = [];
  const args = [date, date];
  const loc = ids(locationIds); const grp = ids(groupIds); const itm = ids(itemIds);
  if (loc.length) { where.push('m.location_id IN (?)'); args.push(loc); }
  if (grp.length) { where.push('g.id IN (?)'); args.push(grp); }
  if (itm.length) { where.push('m.item_id IN (?)'); args.push(itm); }
  const [rows] = await db.query(
    `SELECT l.name AS location,
            COALESCE(g.name, CASE WHEN m.item_name LIKE '10%' THEN 'LOCAL BOX' ELSE 'NON GROUP' END) AS materialGroup,
            m.item_name AS materialName, ROUND(SUM(m.w), 2) AS weight
       FROM (
         SELECT location_id, item_id, item_name, weight AS w FROM wms_stock_entries WHERE kind = 'loose' AND entry_date <= ?
         UNION ALL
         SELECT o.location_id, vi.item_id, vi.item_name, vi.accepted_qty AS w
           FROM wms_van_sheet_items vi
           JOIN wms_van_sheets s ON s.id = vi.sheet_id AND s.status = 'submitted' AND s.sheet_date <= ?
           JOIN wms_van_orders o ON o.id = s.order_id
          WHERE vi.item_id IS NOT NULL
       ) m
       JOIN wms_locations l ON l.id = m.location_id
       LEFT JOIN wms_group_items gi ON gi.item_id = m.item_id
       LEFT JOIN wms_groups g ON g.id = gi.group_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      GROUP BY l.id, l.name, materialGroup, m.item_name
     HAVING weight <> 0
      ORDER BY l.name, materialGroup, m.item_name`,
    args
  );
  return rows;
}

export async function baleReport({ asOf, locationIds, materialNames, db = pool } = {}) {
  checkDate(asOf, 'As-on date');
  const date = isDate(asOf) ? asOf : istNow().toISOString().slice(0, 10);
  const where = ["e.kind = 'bale'", 'e.entry_date <= ?'];
  const args = [date];
  const loc = ids(locationIds);
  const names = (Array.isArray(materialNames) ? materialNames : String(materialNames || '').split('|')).map((s) => s.trim()).filter((s) => BALE_MATERIALS.includes(s));
  if (loc.length) { where.push('e.location_id IN (?)'); args.push(loc); }
  if (names.length) { where.push('e.item_name IN (?)'); args.push(names); }
  const [rows] = await db.query(
    `SELECT l.name AS location, e.item_name AS materialName, SUM(e.bale_count) AS baleCount, ROUND(SUM(e.weight), 2) AS baleWeight
       FROM wms_stock_entries e JOIN wms_locations l ON l.id = e.location_id
      WHERE ${where.join(' AND ')}
      GROUP BY l.id, l.name, e.item_name
     HAVING baleCount <> 0 OR baleWeight <> 0
      ORDER BY l.name, e.item_name`,
    args
  );
  return rows;
}

/** What the Stock Available screens show for one material at one location today: weight, and the bale count. */
export async function stockOnHand(locationId, name, db = pool) {
  const asOf = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const rows = await (BALE_MATERIALS.includes(name) ? baleReport : looseReport)({ asOf, locationIds: [locationId], db });
  const mine = rows.filter((r) => String(r.materialName).trim().toLowerCase() === name.toLowerCase());
  return { weight: mine.reduce((s, r) => s + Number(r.weight ?? r.baleWeight ?? 0), 0), bales: mine.reduce((s, r) => s + Number(r.baleCount || 0), 0) };
}
