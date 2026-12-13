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
