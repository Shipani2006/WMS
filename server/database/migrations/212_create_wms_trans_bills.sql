-- 212_create_wms_trans_bills.sql
-- WMS Trans weighment bills (what the Reports > Summary / Vehicle Transaction / Detail pages read).
-- Separate from the WMS side's wms_weighments on purpose. bill_no is the weighbridge bill number, e.g. KD/GP/2627/11162
-- (location prefix / type / financial year / running number).
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_trans_bills (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  bill_no       VARCHAR(40)  NOT NULL,
  location_id   INT UNSIGNED NULL,
  bill_date     DATE         NOT NULL,
  p_type        VARCHAR(40)  NOT NULL,                    -- Purchase Godown, Purchase Van, Sales Outside, Delivery Chalan ...
  vehicle_no    VARCHAR(30)  NOT NULL DEFAULT '',
  party_name    VARCHAR(200) NOT NULL DEFAULT '',
  load_weight   DECIMAL(12,2) NOT NULL DEFAULT 0,
  empty_weight  DECIMAL(12,2) NOT NULL DEFAULT 0,
  net_weight    DECIMAL(12,2) NOT NULL DEFAULT 0,
  status        ENUM('Open','Closed') NOT NULL DEFAULT 'Closed',
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_bills_no (bill_no),
  KEY idx_wms_trans_bills_date (bill_date, location_id),
  KEY idx_wms_trans_bills_vehicle (vehicle_no),
  CONSTRAINT fk_wtb_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
