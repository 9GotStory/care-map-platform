import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { RecordedFact } from './fact-repository';
import { personIdsInScope } from './person-repository';

/**
 * The registry's contact numbers (#16): reads of the numbers in use, and the rows
 * each named operation writes. Every table is append-only.
 */

export interface ContactNumberRow {
  numberId: string;
  /** The Person whose record holds it: their own when memberId is null. */
  personId: string;
  memberId: string | null;
  number: string;
  effectiveFrom: string;
  recordedAt: string;
  recordedBy: string;
}

/**
 * The numbers in use on the Person's page: their own, their Care Network's named
 * members', and the own numbers of each Person linked as their Caregiver whom the
 * reader may reach (ADR-0009): a linked Person out of reach keeps their numbers.
 */
export async function contactNumbersFor(
  db: D1Database,
  scope: OrganizationScope,
  personId: string,
): Promise<ContactNumberRow[]> {
  const reach = personIdsInScope(scope);
  const { results } = await db
    .prepare(
      `SELECT n.number_id AS numberId, n.person_id AS personId, n.member_id AS memberId,
              n.number, n.effective_from AS effectiveFrom, n.recorded_at AS recordedAt,
              n.recorded_by AS recordedBy
         FROM registry_contact_number n
        WHERE n.number_id NOT IN (SELECT number_id FROM registry_contact_number_end)
          AND (n.person_id = ?
               OR (n.member_id IS NULL
                   AND n.person_id IN (
                     SELECT linked_person_id FROM registry_care_network_member
                      WHERE person_id = ? AND linked_person_id IS NOT NULL)
                   AND n.person_id IN (${reach.sql})))
        ORDER BY n.effective_from, n.recorded_at, n.rowid`,
    )
    .bind(personId, personId, ...reach.binds)
    .all<ContactNumberRow>();
  return results;
}

/** How many contact number facts the Person's record has: each operation adds one. */
export async function contactNumberFactCount(db: D1Database, personId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM registry_contact_number WHERE person_id = ?1)
            + (SELECT COUNT(*) FROM registry_contact_number_end e
                 JOIN registry_contact_number n ON n.number_id = e.number_id
                WHERE n.person_id = ?1) AS n`,
    )
    .bind(personId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export function contactNumberStatement(
  db: D1Database,
  entry: RecordedFact & {
    numberId: string;
    personId: string;
    memberId: string | null;
    number: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_contact_number (number_id, person_id, member_id, number,
         effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.numberId,
      entry.personId,
      entry.memberId,
      entry.number,
      entry.effectiveFrom,
      entry.recordedAt,
      entry.recordedBy,
    );
}

export function contactNumberEndStatement(
  db: D1Database,
  numberId: string,
  fact: RecordedFact,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_contact_number_end (number_id, effective_from, recorded_at,
         recorded_by)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(numberId, fact.effectiveFrom, fact.recordedAt, fact.recordedBy);
}
