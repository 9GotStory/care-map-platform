-- Synthetic Data only (ADR-0018). Evacuation Locations for `pnpm dev`, until staff manage
-- them (9GotStory/care-map#40). Every name is made up, and the villages are those of
-- local-master-data.sql.
INSERT OR IGNORE INTO flood_evacuation_location (location_id, name, village_code) VALUES
  ('EL-SYN-01', 'วัดทดสอบเหนือ', '99010101'),
  ('EL-SYN-02', 'โรงเรียนทดสอบกลาง', '99010103'),
  ('EL-SYN-03', 'ศาลาหมู่บ้านสมมติตะวันออก', '99010201');
