-- 205_create_wms_items_and_group_items.sql
-- WMS Trans > Masters > Group Item Mapping: which material (item) belongs to which group.
-- NEVER edit this file after it has been applied.
CREATE TABLE IF NOT EXISTS wms_items (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name  VARCHAR(120) NOT NULL,                 -- code and name together, e.g. '1011-HEAVY MIXED BOX'
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_items_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_group_items (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id  INT UNSIGNED NOT NULL,
  item_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_group_items (group_id, item_id),
  KEY idx_wms_group_items_item (item_id),
  CONSTRAINT fk_wgi_group FOREIGN KEY (group_id) REFERENCES wms_groups (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_wgi_item  FOREIGN KEY (item_id)  REFERENCES wms_items (id)  ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
