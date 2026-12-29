-- 219_create_api_keys.sql
-- Keys for other applications to READ data from the WMS (/api/external/v1).
-- Only the SHA-256 of a key is stored: the key itself is shown once, when it is created.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_api_keys (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(80)  NOT NULL,
  key_hash      CHAR(64)     NOT NULL,
  key_prefix    VARCHAR(12)  NOT NULL,           -- the first characters, to tell keys apart in the list
  location_id   INT UNSIGNED NULL,               -- NULL: every location
  created_by    VARCHAR(120) NOT NULL DEFAULT '',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at    DATETIME     NULL,               -- UTC; NULL: does not expire
  last_used_at  DATETIME     NULL,               -- UTC
  revoked_at    DATETIME     NULL,               -- UTC
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_api_keys_hash (key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
