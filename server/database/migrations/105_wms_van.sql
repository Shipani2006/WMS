-- WMS Trans > Van: vans, van purchase orders, van sheets. Uses the WMS range (100-199).
-- No foreign keys to wms_locations / wms_items / wms_parties (owned by other modules): ids are checked in the service.
CREATE TABLE IF NOT EXISTS wms_vans (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  vehicle_number VARCHAR(40) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_vans_vehicle (vehicle_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wms_van_orders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  po_no VARCHAR(30) NOT NULL,
  location_id INT UNSIGNED NOT NULL,
  vehicle_number VARCHAR(40) NOT NULL,
  driver_name VARCHAR(80) NULL,
  telecaller_name VARCHAR(80) NULL,
  loadman_count INT NOT NULL DEFAULT 0,
  loadman_names VARCHAR(200) NULL,
  vendor_id INT UNSIGNED NOT NULL,
  material_types VARCHAR(120) NULL,
  estimated_qty DECIMAL(12,2) NOT NULL DEFAULT 0,
  vendor_location VARCHAR(120) NULL,
  kilometer_approx VARCHAR(30) NULL,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_van_orders_po (po_no),
  KEY idx_wvo_date (created_at),
  KEY idx_wvo_loc (location_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wms_van_sheets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id INT UNSIGNED NOT NULL,
  sheet_date DATE NOT NULL,
  odometer_start DECIMAL(10,2) NOT NULL DEFAULT 0,
  odometer_end DECIMAL(10,2) NOT NULL DEFAULT 0,
  loadman_count INT NOT NULL DEFAULT 0,
  telecaller_name VARCHAR(80) NULL,
  gst_type ENUM('GST','Without GST') NOT NULL DEFAULT 'Without GST',
  estimated_qty_order DECIMAL(12,2) NOT NULL DEFAULT 0,
  grading_supervisor VARCHAR(80) NULL,
  gst_no VARCHAR(30) NULL,
  vendor_location VARCHAR(120) NULL,
  diesel DECIMAL(12,2) NOT NULL DEFAULT 0,
  driver_salary DECIMAL(12,2) NOT NULL DEFAULT 0,
  loadman_wages DECIMAL(12,2) NOT NULL DEFAULT 0,
  loadman_bata DECIMAL(12,2) NOT NULL DEFAULT 0,
  driver_bata DECIMAL(12,2) NOT NULL DEFAULT 0,
  food DECIMAL(12,2) NOT NULL DEFAULT 0,
  weighment DECIMAL(12,2) NOT NULL DEFAULT 0,
  other_expenses DECIMAL(12,2) NOT NULL DEFAULT 0,
  incentives DECIMAL(12,2) NOT NULL DEFAULT 0,
  maintenance DECIMAL(12,2) NOT NULL DEFAULT 0,
  deduction DECIMAL(12,2) NOT NULL DEFAULT 0,
  gst_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  remarks VARCHAR(500) NULL,
  vendor_account VARCHAR(500) NULL,
  status ENUM('draft','submitted') NOT NULL DEFAULT 'draft',
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_van_sheets_order (order_id),
  KEY idx_wvs_date (sheet_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wms_van_sheet_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sheet_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  godown_rate DECIMAL(12,2) NOT NULL DEFAULT 0,
  van_rate DECIMAL(12,2) NOT NULL DEFAULT 0,
  party_qty DECIMAL(12,2) NOT NULL DEFAULT 0,
  godown_qty DECIMAL(12,2) NOT NULL DEFAULT 0,
  accepted_qty DECIMAL(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_wvsi_sheet (sheet_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sample vans only (made-up numbers).
INSERT IGNORE INTO wms_vans (vehicle_number) VALUES
 ('TN00VA0001 (Bharath Benz)'), ('TN00VA0002 (Bharath Benz)'), ('KA00VA0003 (Bada Dost)'), ('KA00VA0004 (Eicher)');
