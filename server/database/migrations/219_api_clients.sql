-- 219_api_clients.sql
-- Machine access to this API, for another application of ours (the Conversion app
-- first). A person signs in and gets a JWT; a program cannot, so it carries an API
-- key instead: "X-API-Key: <key>".
--
-- The key itself is NEVER stored. Only its SHA-256 hash is kept, so a copy of this
-- table does not let anyone in. key_prefix is the first 8 characters, kept in clear
-- only so a key can be recognised in a list and revoked ("wmsk_3f9c...").
--
-- A client belongs to ONE location. Every call it makes is pinned to that location,
-- so the Conversion app at Bhosari can never touch another godown's stock.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_api_clients (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(80) NOT NULL,            -- "Conversion app - Bhosari"
  key_prefix   CHAR(8) NOT NULL,
  key_hash     CHAR(64) NOT NULL,               -- sha256 of the whole key, hex
  location_id  INT UNSIGNED NOT NULL,
  scopes       VARCHAR(255) NOT NULL DEFAULT 'conversions:read',
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  calls        INT UNSIGNED NOT NULL DEFAULT 0,
  last_used_at DATETIME NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_api_key_hash (key_hash),
  KEY ix_api_prefix (key_prefix),
  KEY ix_api_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A program retries when a reply is slow or the network drops, and a retried
-- conversion must not become a second bill. The client sends the same
-- "Idempotency-Key" on a retry; the first answer is replayed from here instead of
-- the work being done twice. Rows older than a day are swept away.
CREATE TABLE IF NOT EXISTS wms_api_idempotency (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  client_id   INT UNSIGNED NOT NULL,
  idem_key    VARCHAR(80) NOT NULL,
  endpoint    VARCHAR(120) NOT NULL,
  req_hash    CHAR(64) NOT NULL,                -- the body it was first sent with
  res_status  SMALLINT UNSIGNED NOT NULL,
  res_body    MEDIUMTEXT NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_idem (client_id, idem_key),
  KEY ix_idem_age (created_at),
  CONSTRAINT fk_idem_client FOREIGN KEY (client_id) REFERENCES wms_api_clients (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
