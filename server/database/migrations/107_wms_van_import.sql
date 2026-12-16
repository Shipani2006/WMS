-- Van data that comes from the old system has no vendor master row, vehicle, or item master row:
-- keep the vendor as text and let rates carry more decimals so imported totals stay exact. WMS range (100-199).
ALTER TABLE wms_van_orders MODIFY vendor_id INT UNSIGNED NULL, ADD COLUMN vendor_name VARCHAR(160) NULL AFTER vendor_id;
ALTER TABLE wms_van_sheet_items MODIFY item_id INT UNSIGNED NULL, MODIFY godown_rate DECIMAL(16,6) NOT NULL DEFAULT 0, MODIFY van_rate DECIMAL(16,6) NOT NULL DEFAULT 0;
