-- 207_create_wms_net_entry_items.sql
-- WMS Trans > Masters > NetEntry Mapping: the items (from wms_items) that are weighed with a net entry.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_net_entry_items (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_net_entry_item (item_id),
  CONSTRAINT fk_wnei_item FOREIGN KEY (item_id) REFERENCES wms_items (id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
