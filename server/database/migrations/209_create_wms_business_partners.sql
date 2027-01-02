-- 208_create_wms_business_partners.sql
-- (Replaces 208: the shared database already had a different `wms_parties` table made by the WMS side, so 208 did nothing there. This table has its own name.)
-- WMS Trans > Masters > Business Partner: vendors and customers (thousands of rows), with bank details.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_business_partners (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  party_name     VARCHAR(150) NOT NULL,
  party_type     VARCHAR(30)  NOT NULL,
  contact_no     VARCHAR(30)  NULL,
  location_id    INT UNSIGNED NULL,
  address        VARCHAR(500) NULL,
  gstin          VARCHAR(20)  NULL,
  pan_no         VARCHAR(15)  NULL,
  customer_name  VARCHAR(120) NULL,          -- account holder name
  account_no     VARCHAR(40)  NULL,
  ifsc_code      VARCHAR(15)  NULL,
  bank_name      VARCHAR(80)  NULL,
  branch         VARCHAR(80)  NULL,
  status         ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_business_partners_name_location (party_name, location_id),
  KEY idx_wms_business_partners_type (party_type),
  KEY idx_wms_business_partners_location (location_id),
  CONSTRAINT fk_wbp_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
