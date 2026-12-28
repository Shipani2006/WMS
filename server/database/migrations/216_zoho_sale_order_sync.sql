-- 216_zoho_sale_order_sync.sql
-- Sale orders are raised in Zoho Books, not in WMS, and pulled in on a schedule.
-- Zoho's own ids are kept against each party, material and order so a rename in
-- Zoho never breaks the link, and so a re-sync updates rather than duplicates.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

ALTER TABLE wms_parties
  ADD COLUMN zoho_customer_id VARCHAR(64) NULL AFTER name,
  ADD UNIQUE KEY uq_wms_parties_zoho (zoho_customer_id);

ALTER TABLE wms_materials
  ADD COLUMN zoho_item_id VARCHAR(64) NULL AFTER name,
  ADD UNIQUE KEY uq_wms_materials_zoho (zoho_item_id);

ALTER TABLE wms_sale_orders
  ADD COLUMN zoho_salesorder_id VARCHAR(64) NULL AFTER order_no,
  ADD COLUMN synced_at         TIMESTAMP   NULL AFTER created_at,
  ADD UNIQUE KEY uq_wms_sale_orders_zoho (zoho_salesorder_id);

-- One row per sync run, so the last result can be shown and a failing schedule is visible.
CREATE TABLE IF NOT EXISTS wms_zoho_sync_runs (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  started_at  DATETIME     NOT NULL,
  finished_at DATETIME     NULL,
  status      ENUM('running','ok','failed') NOT NULL DEFAULT 'running',
  fetched     INT UNSIGNED NOT NULL DEFAULT 0,
  created     INT UNSIGNED NOT NULL DEFAULT 0,
  updated     INT UNSIGNED NOT NULL DEFAULT 0,
  skipped     INT UNSIGNED NOT NULL DEFAULT 0,
  message     TEXT         NULL,
  PRIMARY KEY (id),
  KEY idx_wms_zoho_sync_started (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Why an order was passed over, so unmatched customers and items can be fixed.
CREATE TABLE IF NOT EXISTS wms_zoho_sync_skips (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  run_id      INT UNSIGNED NOT NULL,
  order_no    VARCHAR(80)  NULL,
  reason      VARCHAR(255) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_wms_zoho_skips_run (run_id),
  CONSTRAINT fk_wms_zss_run FOREIGN KEY (run_id) REFERENCES wms_zoho_sync_runs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
