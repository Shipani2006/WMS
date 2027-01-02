-- 201_create_wms_machines.sql
-- WMS Trans > Setting > WMS Configuration: one row per weighbridge PC / machine.
-- Migration numbers 201-299 belong to WMS Trans. NEVER edit this file after it has been applied.

CREATE TABLE IF NOT EXISTS wms_machines (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  machine_code      VARCHAR(30)  NOT NULL,          -- e.g. ARCTRD172
  pc_name           VARCHAR(80)  NOT NULL,          -- e.g. DESKTOP-NG0PCSN
  weighment_system  VARCHAR(30)  NOT NULL,          -- '10 Ton', '60 Ton', '1 Ton', 'HO'
  location          VARCHAR(80)  NOT NULL,          -- godown name, as written in the old system
  config_date       DATE         NOT NULL,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wms_machines_code (machine_code),
  KEY idx_wms_machines_location (location)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
