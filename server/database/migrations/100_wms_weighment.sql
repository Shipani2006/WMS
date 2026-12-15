-- 100_wms_weighment.sql
-- WMS module: weighbridge (weighment) entry.
-- Migration numbers 100-199 are reserved for the WMS module (WMS Trans uses 200-299).
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

CREATE TABLE IF NOT EXISTS wms_parties (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code       VARCHAR(30)  NULL,
  name       VARCHAR(150) NOT NULL,
  kind       ENUM('customer','vendor') NOT NULL DEFAULT 'customer',
  is_active  TINYINT(1)   NOT NULL DEFAULT 1,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wms_parties_kind (kind, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_materials (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(150) NOT NULL,
  material_type VARCHAR(60)  NULL,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_weighments (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  bill_no          VARCHAR(40)  NULL,
  vehicle_number   VARCHAR(20)  NOT NULL,
  transaction_type ENUM('Purchase','Sales') NOT NULL,
  location_type    ENUM('Godown','Van','Inter Godown','Outside') NOT NULL,
  party_id         INT UNSIGNED NULL,
  party_name       VARCHAR(150) NULL,
  direction        ENUM('IN','OUT') NOT NULL,
  supervisor_name  VARCHAR(120) NULL,
  weighbridge      VARCHAR(30)  NOT NULL,
  gross_weight     DECIMAL(12,2) NOT NULL DEFAULT 0,
  tare_weight      DECIMAL(12,2) NOT NULL DEFAULT 0,
  material_weight  DECIMAL(12,2) NOT NULL DEFAULT 0,
  remarks          VARCHAR(500) NULL,
  created_by       INT UNSIGNED NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_weighments_bill (bill_no),
  KEY idx_wms_weighments_vehicle (vehicle_number),
  KEY idx_wms_weighments_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_weighment_items (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  weighment_id    BIGINT UNSIGNED NOT NULL,
  material_id     INT UNSIGNED NULL,
  material_type   VARCHAR(60)  NULL,
  material_name   VARCHAR(150) NOT NULL,
  weighbridge     VARCHAR(30)  NOT NULL,
  gross_weight    DECIMAL(12,2) NOT NULL DEFAULT 0,
  material_weight DECIMAL(12,2) NOT NULL DEFAULT 0,
  rate            DECIMAL(12,2) NOT NULL DEFAULT 0,
  rate_adjust     DECIMAL(12,2) NOT NULL DEFAULT 0,
  final_rate      DECIMAL(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_wms_items_weighment (weighment_id),
  CONSTRAINT fk_wms_items_weighment FOREIGN KEY (weighment_id) REFERENCES wms_weighments (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sample master data so the screen can be tried straight away.
INSERT INTO wms_parties (code, name, kind) VALUES
  ('10s01', 'Zakaulla Ataulla Khan', 'customer'),
  ('10s02', 'Adil Sabir Shaikh', 'customer'),
  ('10s03', 'Bashir Akbar Baig', 'customer'),
  ('10s04', 'Shaikh Mohammad Jafar', 'customer'),
  ('10s84', 'Star Scrap Center', 'customer'),
  ('V001',  'Royal Broadband Services', 'vendor'),
  ('V002',  'Ekatva Fabrication', 'vendor'),
  ('V003',  'Mehta Telecom Private Limited', 'vendor');

INSERT INTO wms_materials (name, material_type) VALUES
  ('Iron Scrap', 'Scrap'),
  ('Copper Scrap', 'Scrap'),
  ('Aluminium Scrap', 'Scrap'),
  ('Cable Drum', 'Telecom'),
  ('Plastic Waste', 'Scrap');
