/**
 * Loads the materials (items) and their groups from the old Group Item Mapping screen.
 *   npm run db:seed:group-items
 * Safe to run again. Needs the groups from `npm run db:seed:groups`.
 * NOTE: 71 of the old 81 rows are here (rows 71-80 of the old list were not captured): add the rest below.
 */
import { pool } from '../src/config/db.js';

const MAP = {
  'LOCAL BOX': ['1011-HEAVY MIXED BOX', '1012-THICK CORE', '1013-MOISTURE'],
  'WHITE RECORD': ['2001-WHITE RECORD', '2002-UNSORTED TEXTBOOK', '2003-PURE TEXTBOOK', '2004-BOOK CUTTING', '2005-WHITE RECORD GR II',
    '2006-WHITE RECORD UNSORTED GR- II', '2007-WHITE RECORD UNSORTED GR- I', '2008-PURE WHITE', '2009-SILICON PAPER', '2010-CUP CUTTINGS', '2011-COLOUR CUP CUTTINGS'],
  'OLD NEWS PAPER': ['3001-OLD NEWS PAPER', '3003-ONP BUNDLE', '3004-ONP ENGLISH BUNDLE', '3005-ONP GRADE II', '3006-HIGH MAGAZINE MIXED ONP',
    '3007-MAGAZINE', '3008-MIXED OLD NEWSPAPER', '3002-ONP TAMIL BUNDLE'],
  'COLOUR RECORD/SIZE': ['5001-COLOUR RECORD / SIZE', '5002-ROUGH', '5003-BP', '5004-MIXED WASTE PAPER', '5005-MIXED COLOUR RECORD/SIZE'],
  'NOTE BOOK': ['4001-NOTE BOOK', '4002-MIXED WASTE NOTE BOOK', '4003-RULED NO. 1 CUTTINGS'],
  'SACK KRAFT': ['6001-CEMENT SACK KRAFT', '6002-SACK KRAFT'],
  'BORA': ['7001-BORA', '7002-RAFFIA', '7003-PET BORA', '7004-CUTTING BAG', '7005-CEMENT PLASTIC BAG', '7006-MULTI LAYERED PLASTIC', '7008-LD COVER GRADE II', '7007-LD COVER GRADE I'],
  'NON GROUP': ['8001-NO: 1 JELLY', '8002-ITC PURE WHITE RECORD JELLY', '8003-SCAN BOARD (UNPRINTED)', '8004-DUPLEX', '8005-DUPLEX WITHOUT LAMINATION',
    '8006-ARTBOARD PAPER CUTTING', '8007-TETRA PACK', '8008-SCAN BOARD (PRINTED)', '8010-DUPLEX WITH LAMINATION', '8011-COCONUT SHELL', '8012-COCONUT SHELL WITH COIR'],
  'IRON': ['IR01-ROLLING SCRAP', 'IR02-CASTING SCRAP', 'IR03-MS SCRAP', 'IR04-VMS SCRAP', 'IR05-BAZZAR SCRAP', 'IR06-COMMERCIAL MS SCRAP',
    'IR08-THAGARAM SCRAP', 'IR07-COMMERCIAL LITE MS SCRAP', 'IR09-UNCUT MS SCRAP', 'IR10-V CASTING SCRAP'],
  'ALUMINIUM': ['AL01-ALUMINIUM(BC) SCRAP', 'AL02-ALUMINIUM(AC) SCRAP', 'AL03-ALUMINIUM(TIN) SCRAP', 'AL04-ALUMINIUM CHANNEL(AE) SCRAP',
    'AL05-ALUMINIUM WIRE(AW) SCRAP', 'AL06-ALUMINIUM PATRE(AA) SCRAP', 'AL07-COOKER SCRAP', 'AL08-MOTOR PARTS(MA) SCRAP'],
  'STAINLESS STELL': ['SS01-STAINLESS STEEL(SS-202) SCRAP', 'SS02-STAINLESS STEEL(SS-304) SCRAP'],
};

try {
  const [groups] = await pool.query('SELECT id, name FROM wms_groups');
  const gid = Object.fromEntries(groups.map((g) => [g.name, g.id]));
  let items = 0; let links = 0; let total = 0;
  for (const [group, names] of Object.entries(MAP)) {
    if (!gid[group]) throw new Error(`Group "${group}" is missing: run npm run db:seed:groups first`);
    for (const name of names) {
      total += 1;
      items += (await pool.query('INSERT IGNORE INTO wms_items (name) VALUES (?)', [name]))[0].affectedRows;
      const [[item]] = await pool.query('SELECT id FROM wms_items WHERE name = ?', [name]);
      links += (await pool.query('INSERT IGNORE INTO wms_group_items (group_id, item_id) VALUES (?,?)', [gid[group], item.id]))[0].affectedRows;
    }
  }
  console.log(`[seed-group-items] ${total} mappings: ${items} item(s) and ${links} mapping(s) added.`);
} catch (e) {
  console.error(`[seed-group-items] Failed: ${e.message}`); process.exitCode = 1;
} finally {
  await pool.end();
}
