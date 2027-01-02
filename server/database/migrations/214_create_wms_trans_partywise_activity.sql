-- 214_create_wms_trans_partywise_activity.sql
-- WMS Trans Reports: PartyWise Purchase Report (purchases per day / location / vendor / material) and
-- Activity Log Report (what each user did on a bill).
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_trans_partywise (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_date  DATE NOT NULL,
  location_id    INT UNSIGNED NOT NULL,
  vendor_name    VARCHAR(200) NOT NULL,
  material_group VARCHAR(80) NOT NULL DEFAULT '',
  material_name  VARCHAR(120) NOT NULL,
  quantity       DECIMAL(14,2) NOT NULL DEFAULT 0,
  moisture       DECIMAL(14,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_partywise (purchase_date, location_id, vendor_name, material_name),
  KEY idx_wms_trans_partywise_loc (location_id, purchase_date),
  CONSTRAINT fk_wtp_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_trans_activity (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id      INT UNSIGNED NOT NULL,
  bill_no          VARCHAR(40) NOT NULL DEFAULT '',
  transaction_type VARCHAR(30) NOT NULL DEFAULT '',          -- Purchase, Sales, Draft ...
  material_type    VARCHAR(30) NOT NULL DEFAULT '',          -- Load, Empty, Transaction, Finish
  material_name    VARCHAR(120) NOT NULL DEFAULT '',
  material_weight  DECIMAL(14,2) NOT NULL DEFAULT 0,
  user_name        VARCHAR(80) NOT NULL DEFAULT '',
  logged_at        DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_trans_activity (location_id, bill_no, material_type, material_name, material_weight, user_name, logged_at),
  KEY idx_wms_trans_activity_time (logged_at, location_id),
  KEY idx_wms_trans_activity_bill (bill_no),
  CONSTRAINT fk_wta_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
