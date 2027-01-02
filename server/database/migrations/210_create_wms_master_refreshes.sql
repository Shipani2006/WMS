-- 210_create_wms_master_refreshes.sql
-- WMS Trans > Masters > Refresh: a log of every "Refresh" press. The latest row tells the weighbridge
-- machines when the masters last changed, so they know to load them again.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_master_refreshes (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  refreshed_by  VARCHAR(100) NOT NULL,
  refreshed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wms_master_refreshes_at (refreshed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
