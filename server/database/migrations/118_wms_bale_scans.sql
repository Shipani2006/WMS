-- Bale stickers scanned in the app. The sticker is printed by the bale terminal; the app only reads it.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.
CREATE TABLE IF NOT EXISTS wms_bale_machines (
  machine_code VARCHAR(7)   NOT NULL,
  location_id  INT UNSIGNED NOT NULL,           -- the godown the bale terminal stands in
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (machine_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_bale_scans (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id  INT UNSIGNED  NOT NULL,
  machine_code VARCHAR(7)    NOT NULL,
  bale_no      VARCHAR(5)    NOT NULL,
  material_id  VARCHAR(5)    NOT NULL,
  weight       DECIMAL(12,2) NOT NULL,
  qr_date      VARCHAR(10)   NOT NULL,
  qr_time      VARCHAR(5)    NOT NULL,
  raw          VARCHAR(40)   NOT NULL,
  scanned_by   VARCHAR(60)   NOT NULL DEFAULT '',
  scanned_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- the bale number alone repeats; these four together name one bale
  UNIQUE KEY uq_wbs_bale (machine_code, bale_no, qr_date, qr_time),
  KEY idx_wbs_loc (location_id, scanned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
