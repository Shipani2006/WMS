-- 217_zoho_sale_order_details.sql
-- What Zoho Books carries on a sales order besides the customer and the lines:
-- the vehicle it is going out on, the weighbridge, and anything else worth the
-- operator seeing (driver number, PO number, Books notes) gathered into remarks.
-- Choosing the order on "Sales Order To Sales" then fills the screen in.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

ALTER TABLE wms_sale_orders
  ADD COLUMN vehicle_no   VARCHAR(20)  NULL AFTER party_id,
  ADD COLUMN weigh_type   VARCHAR(10)  NULL AFTER vehicle_no,   -- Load / Empty, when Books says
  ADD COLUMN weighbridge  VARCHAR(50)  NULL AFTER weigh_type,
  ADD COLUMN remarks      VARCHAR(500) NULL AFTER weighbridge;

-- The agreed rate per item comes from the order, not the weighbridge operator.
ALTER TABLE wms_sale_order_items
  ADD COLUMN rate DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER qty;
