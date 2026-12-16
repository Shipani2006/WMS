-- Weighment party now comes from the Business Partner master (wms_business_partners).
ALTER TABLE wms_weighments ADD COLUMN partner_id INT UNSIGNED NULL AFTER party_id;
