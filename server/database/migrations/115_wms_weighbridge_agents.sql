-- One row per scale on a weighbridge PC: its agent connects with a key of its own.
-- Only a hash of the key is kept. WMS range (100-199).
-- NEVER edit this file after it has been applied. Add a new numbered file instead.
CREATE TABLE IF NOT EXISTS wms_weighbridge_agents (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  station      VARCHAR(60)  NOT NULL,          -- the PC's name
  location_id  INT UNSIGNED NOT NULL,
  bridge       VARCHAR(40)  NOT NULL,          -- Weighment One / Weighment Two
  key_hash     CHAR(64)     NOT NULL,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  last_seen_at DATETIME     NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wwa_scale (station, bridge),
  UNIQUE KEY uq_wwa_key (key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
