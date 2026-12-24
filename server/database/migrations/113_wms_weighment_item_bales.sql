-- 113_wms_weighment_item_bales.sql
-- The number of bales typed on a bill line, so the saved bill and its slips can show it.
ALTER TABLE wms_weighment_items ADD COLUMN bales INT UNSIGNED NULL;
