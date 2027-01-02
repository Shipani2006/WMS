-- WMS Trans > Stock Available For Sale: stock ledger for loose items and bale items. WMS range (100-199).
-- Loose stock = these 'loose' rows + the accepted quantity of submitted van sheets. Bale stock = the 'bale' rows.
-- weight/bale_count are signed: positive = stock in, negative = stock out.
CREATE TABLE IF NOT EXISTS wms_stock_entries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_date DATE NOT NULL,
  location_id INT UNSIGNED NOT NULL,
  kind ENUM('loose','bale') NOT NULL,
  item_id INT UNSIGNED NULL,
  item_name VARCHAR(120) NOT NULL,
  bale_count INT NOT NULL DEFAULT 0,
  weight DECIMAL(14,2) NOT NULL DEFAULT 0,
  source VARCHAR(40) NULL,
  note VARCHAR(200) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wse_kind_date (kind, entry_date),
  KEY idx_wse_loc (location_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sample opening stock only (made-up quantities).
INSERT INTO wms_stock_entries (entry_date, location_id, kind, item_id, item_name, weight, source)
SELECT '2026-12-01', l.id, 'loose', i.id, i.name, v.w, 'sample'
FROM (
  SELECT 'Madhavaram' loc, '1001-LOCAL BOX' item, 10988.00 w UNION ALL
  SELECT 'Madhavaram', 'AL03-ALUMINIUM(TIN) SCRAP', 249.00 UNION ALL
  SELECT 'Madhavaram', 'IR03-MS SCRAP', 55412.00 UNION ALL
  SELECT 'Madhavaram', '2001-WHITE RECORD', 7469.60 UNION ALL
  SELECT 'Coimbatore', '1001-LOCAL BOX', 4200.00 UNION ALL
  SELECT 'Coimbatore', 'IR03-MS SCRAP', 8100.00
) v
JOIN wms_locations l ON l.name = v.loc
JOIN wms_items i ON i.name = v.item;

INSERT INTO wms_stock_entries (entry_date, location_id, kind, item_name, bale_count, weight, source)
SELECT '2026-12-01', l.id, 'bale', v.item, v.cnt, v.w, 'sample'
FROM (
  SELECT 'Madhavaram' loc, '1100-LOCAL BOX BALE' item, 4 cnt, 4399.00 w UNION ALL
  SELECT 'Madhavaram', '2100-TW BALE', 33, 37553.00 UNION ALL
  SELECT 'Madhavaram', '5100-COLOUR RECORD /SIZE BALE', 50, 56628.00 UNION ALL
  SELECT 'Coimbatore', '1100-LOCAL BOX BALE', 56, 60495.00 UNION ALL
  SELECT 'Coimbatore', '1200-CORE BALE', 10, 11057.00
) v
JOIN wms_locations l ON l.name = v.loc;
