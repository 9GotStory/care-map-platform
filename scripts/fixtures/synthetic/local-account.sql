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
-- A second synthetic System Administrator, so that a Grant Request can be approved
-- locally (ADR-0038): set TEST_IDENTITY to test|local-second-admin to act as them.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d003', 'ผู้ดูแลระบบคนที่สอง ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-second-admin', '0b9f6a2e-0000-4000-8000-00000000d003');
INSERT OR IGNORE INTO platform_role_assignment (user_id, role, service_unit_id)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d003', 'system_administrator', NULL);
-- The local developer also holds the module activation approver, to try the Modules
-- screen. OI-52 has not named its holder, so account management cannot grant it.
INSERT OR IGNORE INTO platform_permission_set_grant (user_id, permission_set)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'module_activation_approver');
