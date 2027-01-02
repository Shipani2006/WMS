-- Van purchase orders pick their vendor from the Business Partner master (wms_business_partners), the same list the
-- Masters screen maintains. partner_id has no foreign key on purpose (that table belongs to another module).
ALTER TABLE wms_van_orders ADD COLUMN partner_id INT UNSIGNED NULL AFTER vendor_id, ADD KEY idx_van_orders_partner (partner_id);
