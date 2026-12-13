-- Synthetic Data only (ADR-0018). Registry master data for `pnpm dev`, until OI-23
-- supplies the real list of Service Units and the villages each covers. Every name
-- is made up, and the codes sit in the synthetic Geographic Scope 99 / 9901 that
-- `.dev.vars.example` sets, which is not Song district (ADR-0032, BEH-058).
-- Each thing starts at version 1, recorded by the synthetic local account.
INSERT OR IGNORE INTO registry_subdistrict (code) VALUES ('990101'), ('990102');
INSERT OR IGNORE INTO registry_subdistrict_version
  (code, version, name, effective_from, recorded_at, recorded_by) VALUES
  ('990101', 1, 'ตำบลสมมติหนึ่ง', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('990102', 1, 'ตำบลสมมติสอง', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001');
INSERT OR IGNORE INTO registry_village (code, subdistrict_code, village_number) VALUES
  ('99010101', '990101', 1),
  ('99010102', '990101', 2),
  ('99010103', '990101', 3),
  ('99010201', '990102', 1),
  ('99010202', '990102', 2);
INSERT OR IGNORE INTO registry_village_version
  (code, version, name, effective_from, recorded_at, recorded_by) VALUES
  ('99010101', 1, 'บ้านทดสอบเหนือ', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('99010102', 1, 'บ้านทดสอบใต้', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('99010103', 1, 'บ้านทดสอบกลาง', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('99010201', 1, 'บ้านสมมติตะวันออก', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('99010202', 1, 'บ้านสมมติตะวันตก', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001');
-- SU-SYN-01 is the unit of the synthetic Service Unit Staff account in local-account.sql.
INSERT OR IGNORE INTO registry_service_unit (service_unit_id) VALUES
  ('SU-SYN-01'), ('SU-SYN-02'), ('SU-SYN-03');
INSERT OR IGNORE INTO registry_service_unit_version
  (service_unit_id, version, name, kind, effective_from, recorded_at, recorded_by) VALUES
  ('SU-SYN-01', 1, 'รพ.สต.ทดสอบหนึ่ง', 'health_promoting_hospital', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('SU-SYN-02', 1, 'สสช.ทดสอบสอง', 'community_health_station', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('SU-SYN-03', 1, 'รพ.ทดสอบสาม', 'hospital', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001');
-- SU-SYN-03 has no Service Area yet, and 99010103 sits in none: both are normal.
INSERT OR IGNORE INTO registry_service_area_version
  (service_unit_id, version, effective_from, recorded_at, recorded_by) VALUES
  ('SU-SYN-01', 1, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001'),
  ('SU-SYN-02', 1, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '0b9f6a2e-0000-4000-8000-00000000d001');
INSERT OR IGNORE INTO registry_service_area_village (service_unit_id, version, village_code) VALUES
  ('SU-SYN-01', 1, '99010101'),
  ('SU-SYN-01', 1, '99010102'),
  ('SU-SYN-02', 1, '99010201'),
  ('SU-SYN-02', 1, '99010202');
