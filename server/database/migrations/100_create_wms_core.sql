-- 100_create_wms_core.sql
-- WMS (warehouse) core tables. WMS and Transport now share ONE database, users and login.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

-- A user can belong to one godown (NULL = Head Office / all godowns).
ALTER TABLE users ADD COLUMN godown_id INT UNSIGNED NULL AFTER role_id;

CREATE TABLE IF NOT EXISTS wms_godowns (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(80)  NOT NULL,
  code         VARCHAR(4)   NOT NULL,              -- used in bill numbers, e.g. KD
  van_prefix   VARCHAR(4)   NULL,
  is_provisional TINYINT(1) NOT NULL DEFAULT 0,    -- code not confirmed by the client yet
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_godowns_name (name),
  UNIQUE KEY uq_wms_godowns_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_items (
  code     VARCHAR(8)   NOT NULL,
  name     VARCHAR(80)  NOT NULL,
  grp      VARCHAR(60)  NULL,
  kind     ENUM('loose','bale') NOT NULL,
  bale_code VARCHAR(8)  NULL,                      -- loose item -> bale item it converts to
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_partners (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(160) NOT NULL,
  type       ENUM('Vendor','Customer') NOT NULL,
  godown_id  INT UNSIGNED NULL,                    -- NULL = available at every godown
  code       VARCHAR(20)  NULL,
  gstin      VARCHAR(20)  NULL,
  gst_type   VARCHAR(30)  NOT NULL DEFAULT 'business_none',  -- business_gst | business_none | internal
  is_active  TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_wms_partners_type (type, godown_id),
  CONSTRAINT fk_wms_partners_godown FOREIGN KEY (godown_id) REFERENCES wms_godowns (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_rates (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_code  VARCHAR(8)   NOT NULL,
  partner_type ENUM('Vendor','Customer') NOT NULL,
  godown_id  INT UNSIGNED NULL,                    -- NULL = all godowns
  rate       DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_wms_rates_lookup (item_code, partner_type, godown_id),
  CONSTRAINT fk_wms_rates_item FOREIGN KEY (item_code) REFERENCES wms_items (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bill numbers: GODOWN/TYPE/FY/NNNNN, restarts each 1 April per godown + type.
CREATE TABLE IF NOT EXISTS wms_bill_seq (
  godown_code VARCHAR(4) NOT NULL,
  txn_type    VARCHAR(4) NOT NULL,
  fy          CHAR(4)    NOT NULL,                 -- 2627 = Apr 2026 - Mar 2027
  last_no     INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (godown_code, txn_type, fy)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_txns (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  bill_no     VARCHAR(30)  NOT NULL,
  txn_type    ENUM('GP','VP','IP','OP','IN','DC') NOT NULL,
  direction   ENUM('in','out') NOT NULL,
  godown_id   INT UNSIGNED NOT NULL,
  vehicle_no  VARCHAR(20)  NOT NULL,
  partner_id  INT UNSIGNED NULL,
  so_no       VARCHAR(30)  NULL,
  eway_no     VARCHAR(20)  NULL,
  w1_kg       DECIMAL(12,2) NULL,                  -- first weighment
  w2_kg       DECIMAL(12,2) NULL,                  -- second weighment
  status      ENUM('Draft','Finished','Confirmed','Cancelled') NOT NULL DEFAULT 'Finished',
  remarks     VARCHAR(255) NULL,
  created_by  INT UNSIGNED NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_by INT UNSIGNED NULL,
  confirmed_at DATETIME    NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_txns_bill (bill_no),
  KEY idx_wms_txns_godown_date (godown_id, created_at),
  KEY idx_wms_txns_type (txn_type, status),
  CONSTRAINT fk_wms_txns_godown  FOREIGN KEY (godown_id) REFERENCES wms_godowns (id),
  CONSTRAINT fk_wms_txns_partner FOREIGN KEY (partner_id) REFERENCES wms_partners (id),
  CONSTRAINT fk_wms_txns_creator FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_txn_lines (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  txn_id     INT UNSIGNED NOT NULL,
  item_code  VARCHAR(8)   NOT NULL,
  kg         DECIMAL(12,2) NOT NULL,
  moisture_kg DECIMAL(12,2) NOT NULL DEFAULT 0,
  rate       DECIMAL(10,2) NOT NULL DEFAULT 0,
  rate_adj   DECIMAL(10,2) NOT NULL DEFAULT 0,
  final_rate DECIMAL(10,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_wms_lines_txn (txn_id),
  KEY idx_wms_lines_item (item_code),
  CONSTRAINT fk_wms_lines_txn  FOREIGN KEY (txn_id) REFERENCES wms_txns (id) ON DELETE CASCADE,
  CONSTRAINT fk_wms_lines_item FOREIGN KEY (item_code) REFERENCES wms_items (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
