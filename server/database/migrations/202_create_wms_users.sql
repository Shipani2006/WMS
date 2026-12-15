-- 202_create_wms_users.sql
-- WMS Trans > Setting > User Master: the people who use WMS at each location.
-- (Separate from `users`, which are the logins of this web platform.)
-- NEVER edit this file after it has been applied.

CREATE TABLE IF NOT EXISTS wms_locations (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name  VARCHAR(80)  NOT NULL,                 -- as written in the old system, e.g. 'Wagholi- pune'
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_locations_name (name)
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
