-- Synthetic Data only (ADR-0018). Registry master data for `pnpm dev`, until OI-23
-- supplies the real list of Service Units and the villages each covers. Every name
-- is made up, and the codes sit in the synthetic Geographic Scope 99 / 9901 that
-- `.dev.vars.example` sets, which is not Song district (ADR-0032, BEH-058).
INSERT OR IGNORE INTO registry_subdistrict (code, name) VALUES
  ('990101', 'ตำบลสมมติหนึ่ง'),
  ('990102', 'ตำบลสมมติสอง');
INSERT OR IGNORE INTO registry_village (code, subdistrict_code, village_number, name) VALUES
  ('99010101', '990101', 1, 'บ้านทดสอบเหนือ'),
  ('99010102', '990101', 2, 'บ้านทดสอบใต้'),
  ('99010103', '990101', 3, 'บ้านทดสอบกลาง'),
  ('99010201', '990102', 1, 'บ้านสมมติตะวันออก'),
  ('99010202', '990102', 2, 'บ้านสมมติตะวันตก');
-- SU-SYN-01 is the unit of the synthetic Service Unit Staff account in local-account.sql.
INSERT OR IGNORE INTO registry_service_unit (service_unit_id, name, kind) VALUES
  ('SU-SYN-01', 'รพ.สต.ทดสอบหนึ่ง', 'health_promoting_hospital'),
  ('SU-SYN-02', 'สสช.ทดสอบสอง', 'community_health_station'),
  ('SU-SYN-03', 'รพ.ทดสอบสาม', 'hospital');
-- SU-SYN-03 has no Service Area yet, and 99010103 sits in none: both are normal.
INSERT OR IGNORE INTO registry_service_area_village (service_unit_id, village_code) VALUES
  ('SU-SYN-01', '99010101'),
  ('SU-SYN-01', '99010102'),
  ('SU-SYN-02', '99010201'),
  ('SU-SYN-02', '99010202');
