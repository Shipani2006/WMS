-- 098_base_tables_for_wms.sql
-- Three tables that the WMS range (100-199) needs but that the WMS Trans range (200-299) creates,
-- so on a brand new database `npm run db:setup` used to stop part way:
--   106_wms_stock.sql  joins wms_locations and wms_items to seed the opening stock
--   110_auth_token_revocation.sql and 111_auth_token_version.sql  ALTER wms_users
-- Each table is created here exactly as its own 2xx file creates it, and every one of those files
-- uses CREATE TABLE IF NOT EXISTS, so on a database built before this file every statement is a no-op.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

CREATE TABLE IF NOT EXISTS wms_locations (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name  VARCHAR(80)  NOT NULL,                 -- as written in the old system, e.g. 'Wagholi- pune'
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_locations_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The ids are given on purpose: LOCATION_CODES in server/src/modules/wms/wms.service.js maps
-- id -> bill prefix (1 = CH ... 10 = BH, 11 = HY), so these rows must keep these ids.
-- Same names and same order as LOCATIONS in server/database/seed-user-master.js, whose INSERT IGNORE
-- then adds nothing.
INSERT IGNORE INTO wms_locations (id, name) VALUES
  (1,  'Cheemasandra-bangalore'),
  (2,  'Madhavaram'),
  (3,  'Kundrathur'),
  (4,  'Puducherry'),
  (5,  'Coimbatore'),
  (6,  'Harlur-bangalore'),
  (7,  'Thanjavur'),
  (8,  'Dasanapura-bangalore'),
  (9,  'Wagholi- pune'),
  (10, 'Bhosari- pune'),
  (11, 'Hyderabad');

CREATE TABLE IF NOT EXISTS wms_items (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name  VARCHAR(120) NOT NULL,                 -- code and name together, e.g. '1011-HEAVY MIXED BOX'
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_items_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_name      VARCHAR(60)  NOT NULL,
  location_id    INT UNSIGNED NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,        -- bcrypt hash, never the plain password
  status         ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  is_protected   TINYINT(1)   NOT NULL DEFAULT 0,   -- admin accounts that cannot be deleted
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_users_name_location (user_name, location_id),   -- the same name can exist at another location
  KEY idx_wms_users_location (location_id),
  CONSTRAINT fk_wms_users_location FOREIGN KEY (location_id) REFERENCES wms_locations (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
