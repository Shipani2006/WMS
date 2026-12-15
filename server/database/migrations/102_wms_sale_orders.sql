-- 102_wms_sale_orders.sql
-- WMS module (migrations 100-199): "Sales Order To Sales" weighment.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

CREATE TABLE IF NOT EXISTS wms_sale_orders (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_no   VARCHAR(40)  NOT NULL,
  order_date DATE         NOT NULL,
  party_id   INT UNSIGNED NOT NULL,
  status     ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_sale_orders_no (order_no),
  CONSTRAINT fk_wms_so_party FOREIGN KEY (party_id) REFERENCES wms_parties (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wms_sale_order_items (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_order_id INT UNSIGNED NOT NULL,
  material_id   INT UNSIGNED NULL,
  item_name     VARCHAR(150) NOT NULL,
  qty           DECIMAL(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_wms_soi_order (sale_order_id),
  CONSTRAINT fk_wms_soi_order FOREIGN KEY (sale_order_id) REFERENCES wms_sale_orders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE wms_weighments
  ADD COLUMN sale_order_id INT UNSIGNED NULL AFTER party_name,
  ADD COLUMN status ENUM('finished','confirmed') NOT NULL DEFAULT 'finished' AFTER remarks,
  ADD COLUMN confirmed_at DATETIME NULL AFTER status,
  ADD KEY idx_wms_weighments_so (sale_order_id);

-- Sample sale orders so the screen can be tried straight away.
INSERT INTO wms_sale_orders (order_no, order_date, party_id)
  SELECT 'SO/2526/5490', '2026-03-02', id FROM wms_parties WHERE name = 'Star Scrap Center' LIMIT 1;
INSERT INTO wms_sale_orders (order_no, order_date, party_id)
  SELECT 'SO/2627/0012', '2026-12-10', id FROM wms_parties WHERE name = 'Zakaulla Ataulla Khan' LIMIT 1;

INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty)
  SELECT so.id, m.id, m.name, 5000 FROM wms_sale_orders so JOIN wms_materials m ON m.name = 'Iron Scrap' WHERE so.order_no = 'SO/2526/5490';
INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty)
  SELECT so.id, m.id, m.name, 1200 FROM wms_sale_orders so JOIN wms_materials m ON m.name = 'Copper Scrap' WHERE so.order_no = 'SO/2526/5490';
INSERT INTO wms_sale_order_items (sale_order_id, material_id, item_name, qty)
  SELECT so.id, m.id, m.name, 3000 FROM wms_sale_orders so JOIN wms_materials m ON m.name = 'Aluminium Scrap' WHERE so.order_no = 'SO/2627/0012';
