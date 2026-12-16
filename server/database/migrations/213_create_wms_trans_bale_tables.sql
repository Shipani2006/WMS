-- 213_create_wms_trans_bale_tables.sql
-- WMS Trans Reports: Stock Report (a stock snapshot), Bale Conversion Report (one row per conversion bill) and
-- Bale Transaction Report (one row per scanned bale).
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_trans_stock (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id   INT UNSIGNED NOT NULL,
  material_name VARCHAR(120) NOT NULL,
  quantity      DECIMAL(14,2) NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_stock (location_id, material_name),
  CONSTRAINT fk_wts_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_trans_bale_conversions (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  bill_no        VARCHAR(40) NOT NULL,
  location_id    INT UNSIGNED NOT NULL,
  bill_date      DATE NOT NULL,
  from_material  VARCHAR(120) NOT NULL,
  to_material    VARCHAR(120) NOT NULL,
  bale_count     INT NOT NULL DEFAULT 0,
  weight         DECIMAL(12,2) NOT NULL DEFAULT 0,
  status         ENUM('Open','Closed') NOT NULL DEFAULT 'Closed',
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_conv_bill (bill_no),
  KEY idx_wms_trans_conv_date (bill_date, location_id),
  CONSTRAINT fk_wtc_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_trans_bales (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id    INT UNSIGNED NOT NULL,
  scanned_date   DATE NOT NULL,
  supervisor     VARCHAR(80) NOT NULL DEFAULT '',
  bale_no        VARCHAR(30) NOT NULL,
  qr_date        VARCHAR(20) NOT NULL DEFAULT '',          -- as printed on the bale label, e.g. 14-12-202609:57
  weight         DECIMAL(12,2) NOT NULL DEFAULT 0,
  material_name  VARCHAR(120) NOT NULL,
  status         VARCHAR(20) NOT NULL DEFAULT '',          -- Billed, ...
  party_name     VARCHAR(200) NOT NULL DEFAULT '',
  invoice_no     VARCHAR(40) NOT NULL DEFAULT '',
  invoice_date   DATE NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_bales (location_id, bale_no, material_name, qr_date),
  KEY idx_wms_trans_bales_date (scanned_date, location_id),
  CONSTRAINT fk_wtbl_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
