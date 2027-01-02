-- 101_wms_weighment_dispatch.sql
-- WMS module (migrations 100-199): Eway bill / dispatch details and moisture per material line.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

ALTER TABLE wms_weighments
  ADD COLUMN eway_bill_no  VARCHAR(30) NULL AFTER remarks,
  ADD COLUMN dispatched_at DATETIME    NULL AFTER eway_bill_no;

ALTER TABLE wms_weighment_items
  ADD COLUMN moisture DECIMAL(6,2) NOT NULL DEFAULT 0 AFTER final_rate;
