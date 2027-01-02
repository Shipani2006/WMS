-- WMS: Load Sheet (lorry freight and advance/balance per invoice). WMS range 100-199.
CREATE TABLE IF NOT EXISTS wms_load_sheets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  inv_no VARCHAR(40) NOT NULL,
  load_date DATE NOT NULL,
  lorry_no VARCHAR(30) NOT NULL,
  transport_name VARCHAR(120) NOT NULL,
  mill_name VARCHAR(120) NULL,
  material_name VARCHAR(120) NOT NULL,
  total_tonage DECIMAL(10,2) NOT NULL DEFAULT 0,
  deduction DECIMAL(10,2) NOT NULL DEFAULT 0,
  per_ton DECIMAL(12,2) NOT NULL DEFAULT 0,
  round_off DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  load_charge DECIMAL(12,2) NOT NULL DEFAULT 0,
  lorry_adv DECIMAL(14,2) NOT NULL DEFAULT 0,
  second_weighment DECIMAL(12,2) NOT NULL DEFAULT 0,
  adv_payable DECIMAL(14,2) NOT NULL DEFAULT 0,
  lorry_bal DECIMAL(14,2) NOT NULL DEFAULT 0,
  bal_pay_date DATE NULL,
  adv_bal DECIMAL(14,2) NOT NULL DEFAULT 0,
  lorry_bal_paid TINYINT(1) NOT NULL DEFAULT 0,
  account_name VARCHAR(120) NULL,
  account_number VARCHAR(40) NULL,
  ifsc_code VARCHAR(20) NULL,
  veh_no INT NULL,
  vendor_code VARCHAR(30) NULL,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ls_date (load_date),
  KEY idx_ls_inv (inv_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sample rows only: made-up names, account numbers and IFSC codes.
INSERT INTO wms_load_sheets
 (inv_no, load_date, lorry_no, transport_name, mill_name, material_name, total_tonage, deduction, per_ton, round_off, total_amount, load_charge, lorry_adv, second_weighment, adv_payable, lorry_bal, bal_pay_date, adv_bal, lorry_bal_paid, account_name, account_number, ifsc_code, veh_no, vendor_code)
VALUES
 ('SAMPLE/IN/2627/00001','2026-12-01','TN00AA0001','Sample Transport One','Sample Mill A','1100-LOCAL BOX BALE',26.95,0.2,1400,-9,37300,1300,36000,0,31000,5000,'2026-12-30',5000,0,'Sample Transport One','0000000000001','TEST0000001',21,'T001'),
 ('SAMPLE/IN/2627/00002','2026-12-02','TN00AA0002','Sample Transport Two','Sample Mill B','1100-LOCAL BOX BALE',22.15,0,600,10,13300,0,13300,0,10300,3000,'2026-12-20',3000,1,'Sample Transport Two','0000000000002','TEST0000002',21,'T002'),
 ('SAMPLE/IN/2627/00003','2026-12-03','TN00AA0003','Sample Transport Three','Sample Mill C','1100-LOCAL BOX BALE',22.08,0,600,52,13300,0,13300,0,10300,3000,'2026-12-25',3000,0,'Sample Transport Three','0000000000003','TEST0000003',21,'T003');
