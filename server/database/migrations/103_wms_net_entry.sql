-- 103_wms_net_entry.sql
-- WMS module (migrations 100-199): "Purchase (Net Entry)" weighment - the net weight is taken directly,
-- there is no gross / tare pair. Also adds godowns to the party list.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.

ALTER TABLE wms_parties
  MODIFY COLUMN kind ENUM('customer','vendor','godown') NOT NULL DEFAULT 'customer';

ALTER TABLE wms_weighments
  ADD COLUMN entry_kind ENUM('gross','net','sale') NOT NULL DEFAULT 'gross' AFTER sale_order_id;

UPDATE wms_weighments SET entry_kind = 'sale' WHERE sale_order_id IS NOT NULL;

-- Sample godowns so the Type = Godown list is not empty.
INSERT INTO wms_parties (code, name, kind) VALUES
  (NULL, 'Thanjavur Godown', 'godown'),
  (NULL, 'Bhosari- Pune Godown', 'godown'),
  (NULL, 'Wagholi- Pune Godown', 'godown'),
  (NULL, 'Hyderabad Godown', 'godown');
