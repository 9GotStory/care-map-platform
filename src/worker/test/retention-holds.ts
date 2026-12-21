/**
 * Retention Holds as a fixture states them (#25): nothing places or ends one in V1, for their
 * management is outside it (Spec #1). Synthetic Data only (ADR-0018).
 */

const APPROVER = 'ผู้อนุมัติสมมติ';

export const placeHold = (
  db: D1Database,
  hold: { holdId: string; moduleId: string; personId?: string },
) =>
  db
    .prepare(
      `INSERT INTO platform_retention_hold (hold_id, module_id, person_id, reason, approved_by,
         starts_on, review_on)
       VALUES (?, ?, ?, 'รอผลการพิจารณา (ข้อมูลสมมติ)', ?, '2026-12-01', '2027-06-01')`,
    )
    .bind(hold.holdId, hold.moduleId, hold.personId ?? null, APPROVER)
    .run();

export const endHold = (db: D1Database, holdId: string) =>
  db
    .prepare(
      `INSERT INTO platform_retention_hold_end (hold_id, reason, ended_by, ended_at)
       VALUES (?, 'พิจารณาเสร็จแล้ว (ข้อมูลสมมติ)', ?, '2026-12-20T00:00:00.000Z')`,
    )
    .bind(holdId, APPROVER)
    .run();
