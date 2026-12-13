/** Activates a Module for API tests with a synthetic approval, as local fixtures do (#10). */
export async function activateModule(
  db: D1Database,
  moduleId: string,
  processingDeclarationVersion: string,
  approvedBy: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
         processing_declaration_version, review_references, reason, approved_by, changed_at)
       VALUES (?, 1, 'not_activated', 'activated', ?, '["REVIEW-SYN-TEST-001"]',
         'เปิดใช้สำหรับการทดสอบ (ข้อมูลสมมติ)', ?, '2026-12-10T00:00:00.000Z')`,
    )
    .bind(moduleId, processingDeclarationVersion, approvedBy)
    .run();
}
