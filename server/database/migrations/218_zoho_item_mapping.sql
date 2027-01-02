-- 218_zoho_item_mapping.sql
-- Zoho Books sells the item codes of wms_items ("2100-TW BALE"), not the handful
-- of names in wms_materials, so the Zoho item id is kept against wms_items too.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

ALTER TABLE wms_items
  ADD COLUMN zoho_item_id VARCHAR(64) NULL AFTER name,
  ADD UNIQUE KEY uq_wms_items_zoho (zoho_item_id);
