/**
 * Enters the made-up accounts of the Test Identity where they are missing. One that is there stays
 * as it is, so a developer can close it or change it.
 */
export async function enterMissingTestAccounts(db: D1Database): Promise<void> {
  await db
    .prepare(
      `INSERT INTO user_account (email, name, role, is_system_administrator, status) VALUES
         ('test-office@example.com', 'สมมติ หนึ่ง', 'district_health_office_staff', 0, 'open'),
         ('test-admin@example.com', 'สมมติ สอง', NULL, 1, 'open'),
         ('test-office-admin@example.com', 'สมมติ สาม', 'district_health_office_staff', 1, 'open'),
         ('test-closed@example.com', 'สมมติ สี่', 'district_health_office_staff', 0, 'closed')
       ON CONFLICT (email) DO NOTHING`,
    )
    .run();
}
