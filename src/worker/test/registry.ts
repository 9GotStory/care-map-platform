import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';

/**
 * Appends the next version of a Vulnerability Membership for the Person of this
 * name, as a later ADL Assessment would. Test arrangement only: the registry has
 * no command that changes a membership yet. Synthetic Data only (ADR-0018).
 */
export async function recordMembership(
  db: D1Database,
  fullName: string,
  change: { group: VulnerabilityGroup; state: 'member' | 'ended'; effectiveFrom: string },
): Promise<void> {
  const { group, state, effectiveFrom } = change;
  await db
    .prepare(
      `INSERT INTO registry_vulnerability_membership_version (person_id, vulnerability_group,
         version, state, assessment_id, effective_from, recorded_at, recorded_by)
       SELECT i.person_id, ?,
              COALESCE((SELECT MAX(version) FROM registry_vulnerability_membership_version
                         WHERE person_id = i.person_id AND vulnerability_group = ?), 0) + 1,
              ?,
              (SELECT assessment_id FROM registry_adl_assessment
                WHERE person_id = i.person_id LIMIT 1),
              ?, ?, 'test'
         FROM registry_person_identity_version i
        WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(group, group, state, effectiveFrom, `${effectiveFrom}T00:00:00.000Z`, fullName)
    .run();
}

/**
 * Appends the next Vital Status or Registration Status version for the Person of
 * this name, as recording a death or ending a registration will. Test arrangement
 * only: the registry has no command for either yet. Synthetic Data only (ADR-0018).
 */
export async function recordStatus(
  db: D1Database,
  fullName: string,
  change:
    | { kind: 'vital'; status: 'alive' | 'deceased' | 'unknown' }
    | { kind: 'registration'; status: 'active' | 'inactive' | 'moved_out' | 'registered_in_error' },
): Promise<void> {
  const table =
    change.kind === 'vital'
      ? 'registry_vital_status_version'
      : 'registry_registration_status_version';
  await db
    .prepare(
      `INSERT INTO ${table} (person_id, version, status, effective_from, recorded_at, recorded_by, source)
       SELECT i.person_id,
              (SELECT MAX(version) FROM ${table} WHERE person_id = i.person_id) + 1,
              ?, '2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00.000Z', 'test', 'test'
         FROM registry_person_identity_version i
        WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(change.status, fullName)
    .run();
}

/**
 * A Person with no Residence and no unit, as a migrated record may arrive. Test
 * arrangement only: registration always records a Dwelling. Synthetic Data only.
 */
export async function insertPersonWithoutResidence(
  db: D1Database,
  personId: string,
  fullName: string,
): Promise<void> {
  const stamp = ['2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00.000Z', 'test', 'migration'];
  await db.batch([
    db
      .prepare(
        'INSERT INTO registry_person (person_id, registered_at, registered_by) VALUES (?, ?, ?)',
      )
      .bind(personId, stamp[0], 'test'),
    db
      .prepare(
        `INSERT INTO registry_person_identity_version (person_id, version, full_name, sex,
           birth_date_precision, birth_date, effective_from, recorded_at, recorded_by, source)
         VALUES (?, 1, ?, 'unknown', 'unknown', NULL, ?, ?, ?, ?)`,
      )
      .bind(personId, fullName, ...stamp),
    db
      .prepare(
        `INSERT INTO registry_care_responsibility_version (person_id, version,
           primary_service_unit_id, effective_from, recorded_at, recorded_by, source)
         VALUES (?, 1, NULL, ?, ?, ?, ?)`,
      )
      .bind(personId, ...stamp),
    db
      .prepare(
        `INSERT INTO registry_vital_status_version (person_id, version, status,
           effective_from, recorded_at, recorded_by, source) VALUES (?, 1, 'alive', ?, ?, ?, ?)`,
      )
      .bind(personId, ...stamp),
    db
      .prepare(
        `INSERT INTO registry_registration_status_version (person_id, version, status, reason,
           effective_from, recorded_at, recorded_by, source) VALUES (?, 1, 'active', NULL, ?, ?, ?, ?)`,
      )
      .bind(personId, ...stamp),
  ]);
}
