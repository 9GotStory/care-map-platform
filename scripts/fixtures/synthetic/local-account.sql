-- Synthetic Data only. A local developer account for `pnpm dev` with the test authentication adapter.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'นักพัฒนา ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-developer', '0b9f6a2e-0000-4000-8000-00000000d001');
-- The local developer may read the Audit Log, to try the Audit Viewer.
INSERT OR IGNORE INTO platform_permission_set_grant (user_id, permission_set)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'audit_viewer');
-- The local developer is also a System Administrator, so account management is their home.
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'system_administrator', NULL);
-- A synthetic Service Unit Staff account to manage.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d002', 'สมศรี ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-unit-staff', '0b9f6a2e-0000-4000-8000-00000000d002');
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d002', 'service_unit_staff', 'SU-SYN-01');
-- Staff of a second unit, which a Transfer can give a Person to (#59): set TEST_IDENTITY to
-- test|local-second-unit-staff to act as them.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d005', 'สมปอง ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-second-unit-staff', '0b9f6a2e-0000-4000-8000-00000000d005');
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d005', 'service_unit_staff', 'SU-SYN-02');
-- A synthetic District Health Office Staff account, to register a Person for any unit
-- or as Unassigned (#12): set TEST_IDENTITY to test|local-district-staff to act as them.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d004', 'สมชาย สาธารณสุขอำเภอ ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-district-staff', '0b9f6a2e-0000-4000-8000-00000000d004');
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d004', 'district_health_office_staff', NULL);
-- They are also an Event Coordinator, to declare a Flood Event (#27).
INSERT OR IGNORE INTO platform_permission_set_grant (user_id, permission_set)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d004', 'event_coordinator');
-- A second synthetic System Administrator, so that taking the role from one, or suspending
-- one, can be tried locally (ADR-0041): set TEST_IDENTITY to test|local-second-admin to act as them.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d003', 'ผู้ดูแลระบบคนที่สอง ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-second-admin', '0b9f6a2e-0000-4000-8000-00000000d003');
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d003', 'system_administrator', NULL);
-- The local developer also holds the module activation approver, to try the Modules
-- screen; account management grants it like any other permission set (ADR-0041).
INSERT OR IGNORE INTO platform_permission_set_grant (user_id, permission_set)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'module_activation_approver');
-- And the delivery reviewer, to try the delivery review (#11). OI-52 has not named its
-- holder, so account management cannot grant it.
INSERT OR IGNORE INTO platform_permission_set_grant (user_id, permission_set)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'delivery_reviewer');
-- Local fixtures activate Modules with synthetic approval references (#10): the
-- registry is Activated by the local developer, as on the Modules screen. Each version
-- below is the one the Module's manifest declares; the Worker tests fail when they differ,
-- and a Local D1 seeded under an older version is reset and seeded again (#290). Each
-- cites one reference for each review becoming Activated requires (ADR-0040; #75), and the
-- same three as the list a Worker from before migration 0037 reads. A Local D1 seeded
-- before then keeps its rows, which name no kind, until it is reset and seeded again.
INSERT OR IGNORE INTO platform_module_status_change (module_id, sequence, from_status, to_status,
  processing_declaration_version, purpose_and_legal_basis_review_reference,
  security_review_reference, migration_verification_reference, review_references,
  reason, approved_by, changed_at)
VALUES ('registry', 1, 'not_activated', 'activated', 'registry-draft-5',
  'PLBR-SYN-LOCAL-001', 'SECURITY-SYN-LOCAL-001', 'MIGRATION-SYN-LOCAL-001',
  '["PLBR-SYN-LOCAL-001","SECURITY-SYN-LOCAL-001","MIGRATION-SYN-LOCAL-001"]',
  'เปิดใช้สำหรับการพัฒนาในเครื่อง (ข้อมูลสมมติ)',
  '0b9f6a2e-0000-4000-8000-00000000d001', '2026-12-10T00:00:00.000Z');
-- The PM2.5 Module too (#41), which reads only the mock air-quality provider.
INSERT OR IGNORE INTO platform_module_status_change (module_id, sequence, from_status, to_status,
  processing_declaration_version, purpose_and_legal_basis_review_reference,
  security_review_reference, migration_verification_reference, review_references,
  reason, approved_by, changed_at)
VALUES ('pm25', 1, 'not_activated', 'activated', 'pm25-draft-7',
  'PLBR-SYN-LOCAL-002', 'SECURITY-SYN-LOCAL-002', 'MIGRATION-SYN-LOCAL-002',
  '["PLBR-SYN-LOCAL-002","SECURITY-SYN-LOCAL-002","MIGRATION-SYN-LOCAL-002"]',
  'เปิดใช้สำหรับการพัฒนาในเครื่อง (ข้อมูลสมมติ)',
  '0b9f6a2e-0000-4000-8000-00000000d001', '2026-12-15T00:00:00.000Z');
-- And the Flood Module (#27).
INSERT OR IGNORE INTO platform_module_status_change (module_id, sequence, from_status, to_status,
  processing_declaration_version, purpose_and_legal_basis_review_reference,
  security_review_reference, migration_verification_reference, review_references,
  reason, approved_by, changed_at)
VALUES ('flood', 1, 'not_activated', 'activated', 'flood-draft-3',
  'PLBR-SYN-LOCAL-003', 'SECURITY-SYN-LOCAL-003', 'MIGRATION-SYN-LOCAL-003',
  '["PLBR-SYN-LOCAL-003","SECURITY-SYN-LOCAL-003","MIGRATION-SYN-LOCAL-003"]',
  'เปิดใช้สำหรับการพัฒนาในเครื่อง (ข้อมูลสมมติ)',
  '0b9f6a2e-0000-4000-8000-00000000d001', '2026-12-15T00:00:00.000Z');
