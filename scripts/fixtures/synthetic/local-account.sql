-- Synthetic Data only. A local developer account for `pnpm dev` with the test authentication adapter.
INSERT OR IGNORE INTO platform_user_account (user_id, display_name, status)
VALUES ('0b9f6a2e-0000-4000-8000-00000000d001', 'นักพัฒนา ทดสอบ', 'approved');
INSERT OR IGNORE INTO platform_external_identity (issuer, subject, user_id)
VALUES ('test', 'local-developer', '0b9f6a2e-0000-4000-8000-00000000d001');
