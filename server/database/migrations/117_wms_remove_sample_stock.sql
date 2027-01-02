-- 106_wms_stock.sql put made-up opening stock in (source = 'sample'). A real install starts with none.
-- Only those rows are removed; stock from bills, van sheets and imports is not touched.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.
DELETE FROM wms_stock_entries WHERE source = 'sample';
