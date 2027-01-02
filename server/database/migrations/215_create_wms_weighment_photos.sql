-- 215_create_wms_weighment_photos.sql
-- Photos of the vehicle taken at the weighbridge, one set per weighing leg.
-- The printed sorting bill has LOAD PHOTOS and EMPTY PHOTOS bands that these fill.
--
-- A photo is taken when the weight is read, which is BEFORE the bill exists, so
-- weighment_id is null at first and the shots of one entry are grouped by
-- capture_token. Finish attaches them. Anything still unattached after a while
-- was an abandoned entry and can be swept up (see cleanup in wms.service.js).
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_weighment_photos (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  weighment_id  BIGINT UNSIGNED NULL,   -- matches wms_weighments.id, which is BIGINT
  capture_token CHAR(32) NOT NULL,
  leg           ENUM('Load','Empty') NOT NULL,
  camera        TINYINT UNSIGNED NOT NULL,
  bridge        VARCHAR(40) NOT NULL DEFAULT '',
  file_path     VARCHAR(255) NOT NULL,
  bytes         INT UNSIGNED NOT NULL DEFAULT 0,
  taken_at      DATETIME NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- one shot per camera per leg in a single entry; a retake replaces it
  UNIQUE KEY uq_wwp_shot (capture_token, leg, camera),
  KEY ix_wwp_weighment (weighment_id),
  KEY ix_wwp_unattached (weighment_id, taken_at),
  CONSTRAINT fk_wwp_weighment FOREIGN KEY (weighment_id) REFERENCES wms_weighments (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
