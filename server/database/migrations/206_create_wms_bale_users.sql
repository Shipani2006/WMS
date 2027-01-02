-- 206_create_wms_bale_users.sql
-- WMS Trans > Masters > Bale User Mapping: the bale users of each location.
-- user_no is the "User ID" of the old screen: 1, 2, 3... counted separately at every location.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_bale_users (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_no      INT UNSIGNED NOT NULL,
  user_name    VARCHAR(80)  NOT NULL,
  location_id  INT UNSIGNED NOT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_bale_users_no (location_id, user_no),
  CONSTRAINT fk_wbu_location FOREIGN KEY (location_id) REFERENCES wms_locations (id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
