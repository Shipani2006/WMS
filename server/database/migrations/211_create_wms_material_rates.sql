-- 211_create_wms_material_rates.sql
-- WMS Trans > Masters > Material Rate Update: the rate of each item for a location, a kind of business
-- partner (Individual Items / Customer / Vendor), one partner (party_id 0 = all individuals) and a
-- transaction type (Purchase / Sales).
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_material_rates (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id       INT UNSIGNED NOT NULL,
  partner_type      ENUM('Individual Items','Customer','Vendor') NOT NULL,
  party_id          INT UNSIGNED NOT NULL DEFAULT 0,       -- wms_business_partners.id; 0 for Individual Items
  transaction_type  ENUM('Purchase','Sales') NOT NULL,
  item_id           INT UNSIGNED NOT NULL,
  rate              DECIMAL(12,2) NOT NULL,
  updated_by        VARCHAR(100) NULL,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_material_rates (location_id, partner_type, party_id, transaction_type, item_id),
  KEY idx_wms_material_rates_item (item_id),
  CONSTRAINT fk_wmr_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_wmr_item     FOREIGN KEY (item_id)     REFERENCES wms_items (id)     ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
