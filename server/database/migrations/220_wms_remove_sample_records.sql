-- F5 of the developer guide: "a new database starts with zero stock", and it says to
-- check load sheets, vans and sale orders for sample rows too. 117 removed the sample
-- stock; these three were left behind, so a fresh install still opened with made-up
-- load sheets carrying fake bank account and IFSC numbers.
--
-- Only the exact rows that 102, 104 and 105 insert are named here, and only where
-- nothing real refers to them. A godown that has already used one keeps it.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

-- 104_wms_load_sheets.sql: three sheets for "Sample Mill A/B/C" with test bank details
DELETE FROM wms_load_sheets
 WHERE inv_no IN ('SAMPLE/IN/2627/00001', 'SAMPLE/IN/2627/00002', 'SAMPLE/IN/2627/00003');

-- 102_wms_sale_orders.sql: two orders and their lines. Kept if a bill was ever sold
-- against one, which would otherwise leave that bill pointing at nothing.
DELETE FROM wms_sale_order_items
 WHERE sale_order_id IN (
   SELECT id FROM (
     SELECT o.id FROM wms_sale_orders o
      WHERE o.order_no IN ('SO/2526/5490', 'SO/2627/0012')
        AND NOT EXISTS (SELECT 1 FROM wms_weighments w WHERE w.sale_order_id = o.id)
   ) AS unused
 );

DELETE FROM wms_sale_orders
 WHERE order_no IN ('SO/2526/5490', 'SO/2627/0012')
   AND NOT EXISTS (SELECT 1 FROM wms_weighments w WHERE w.sale_order_id = wms_sale_orders.id);

-- 105_wms_van.sql: four placeholder lorries. Kept if a van order names one.
DELETE FROM wms_vans
 WHERE vehicle_number IN (
     'TN00VA0001 (Bharath Benz)', 'TN00VA0002 (Bharath Benz)',
     'KA00VA0003 (Bada Dost)', 'KA00VA0004 (Eicher)')
   AND NOT EXISTS (
     SELECT 1 FROM wms_van_orders v WHERE v.vehicle_number = wms_vans.vehicle_number);
