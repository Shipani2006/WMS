-- 112_wms_bill_counters.sql
-- The last bill number used for each series (location / GP or DC / financial year). A number is never given out twice, even after a bill is deleted.
CREATE TABLE IF NOT EXISTS wms_bill_counters (
  prefix  VARCHAR(40) NOT NULL,
  last_no INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
