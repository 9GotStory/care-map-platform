/**
 * Enters the made-up accounts of the Test Identity where they are missing. One that is there stays
 * as it is, so a developer can close it or change it.
 */
export async function enterMissingTestAccounts(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(
      `INSERT INTO user_account (email, name, role, is_system_administrator, status) VALUES
         ('test-office@example.com', 'สมมติ เอ', 'district_health_office_staff', 0, 'open'),
         ('test-admin@example.com', 'สมมติ บี', NULL, 1, 'open'),
         ('test-office-admin@example.com', 'สมมติ ซี', 'district_health_office_staff', 1, 'open'),
         ('test-closed@example.com', 'สมมติ ดี', 'district_health_office_staff', 0, 'closed')
       ON CONFLICT (email) DO NOTHING`,
    ),
    // Staff of a unit are there once a Source Update has brought the unit.
    db.prepare(
      `INSERT INTO user_account (email, name, role, is_system_administrator, service_unit_code)
       SELECT 'test-unit@example.com', 'สมมติ อี', 'service_unit_staff', 0, code
       FROM service_unit WHERE code = 'synthetic-source-1'
       UNION ALL
       SELECT 'test-unit-admin@example.com', 'สมมติ เอฟ', 'service_unit_staff', 1, code
       FROM service_unit WHERE code = 'synthetic-source-2'
       ON CONFLICT (email) DO NOTHING`,
    ),
  ]);
}
