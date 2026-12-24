-- What the printed bill needs: when the two weights were taken, and who made the bill.
ALTER TABLE wms_weighments
  ADD COLUMN in_time DATETIME NULL,
  ADD COLUMN out_time DATETIME NULL,
  ADD COLUMN created_by_name VARCHAR(80) NULL;
