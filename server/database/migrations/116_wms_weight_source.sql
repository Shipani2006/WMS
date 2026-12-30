-- Where each weight on a bill came from: read off a scale, typed, simulated, or sent by another application.
-- Every reading handed to a screen is kept, and compared with the weights when the bill is saved.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.
CREATE TABLE IF NOT EXISTS wms_weight_readings (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token        CHAR(32)      NOT NULL,          -- one entry on one screen
  user_id      VARCHAR(20)   NOT NULL,
  station      VARCHAR(60)   NOT NULL DEFAULT '',
  bridge       VARCHAR(40)   NOT NULL,
  leg          VARCHAR(10)   NOT NULL DEFAULT '',   -- Load / Empty / '' for a material
  weight       DECIMAL(12,2) NOT NULL,
  source       VARCHAR(10)   NOT NULL,          -- read / simulated
  weighment_id BIGINT UNSIGNED NULL,            -- the bill that used it
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wwr_token (token, user_id),
  KEY idx_wwr_weighment (weighment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE wms_weighments
  ADD COLUMN gross_source VARCHAR(10) NULL AFTER gross_weight,
  ADD COLUMN tare_source  VARCHAR(10) NULL AFTER tare_weight;

ALTER TABLE wms_weighment_items
  ADD COLUMN weight_source VARCHAR(10) NULL AFTER material_weight;
