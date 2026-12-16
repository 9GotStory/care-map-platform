import type { CaregiverRole } from '@shared/schemas/care-network';
import type { NoneFactRow, RecordedFact } from './fact-repository';
import type { Ending } from './history-repository';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { standingIdOf } from '../aliases/alias-repository';
import { CURRENT_FACTS, inBatch, latest, personIdsInScope } from './person-repository';

/**
 * The registry's Care Network (#16): its members, as recorded, and the rows each
 * named operation writes. Every table is append-only.
 */

/** One member of a Person's Care Network, as recorded, with when it ended if it has. */
export interface MemberRow extends RecordedFact, Ending {
  memberId: string;
  kind: 'caregiver' | 'health_volunteer';
  role: CaregiverRole | null;
  /** The name as written, or for a linked Caregiver the name their Person now has. */
  name: string;
  linkedPersonId: string | null;
}

/** Every member of the Person's Care Network, the one who joined first first. */
export async function careNetworkMembers(db: D1Database, personId: string): Promise<MemberRow[]> {
  const { results } = await db
    .prepare(
      `SELECT m.member_id AS memberId, m.kind, m.role, m.linked_person_id AS linkedPersonId,
              COALESCE(m.full_name, i.full_name) AS name,
              m.effective_from AS effectiveFrom, m.recorded_at AS recordedAt,
              m.recorded_by AS recordedBy, e.effective_from AS endedFrom,
              e.recorded_at AS endRecordedAt, e.recorded_by AS endRecordedBy
         FROM registry_care_network_member m
         LEFT JOIN registry_person_identity_version i
           ON i.person_id = m.linked_person_id AND ${latest('registry_person_identity_version', 'i')}
         LEFT JOIN registry_care_network_member_end e ON e.member_id = m.member_id
        WHERE m.person_id = ?
        ORDER BY m.effective_from, m.recorded_at, m.rowid`,
    )
    .bind(personId)
    .all<MemberRow>();
  return results;
}

/** How many Care Network facts the Person has: each operation adds at least one. */
export async function careNetworkFactCount(db: D1Database, personId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM registry_care_network_member WHERE person_id = ?1)
            + (SELECT COUNT(*) FROM registry_care_network_member_end e
                 JOIN registry_care_network_member m ON m.member_id = e.member_id
                WHERE m.person_id = ?1)
            + (SELECT COUNT(*) FROM registry_primary_caregiver_version WHERE person_id = ?1)
            + (SELECT COUNT(*) FROM registry_none_fact_version
                WHERE person_id = ?1 AND subject = 'caregiver') AS n`,
    )
    .bind(personId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** A new member of the Care Network: named as written, or linked to a Person. */
export interface NewMember extends RecordedFact {
  memberId: string;
  personId: string;
  kind: MemberRow['kind'];
  role: CaregiverRole | null;
  who: { name: string } | { personId: string };
}

export function memberStatement(db: D1Database, m: NewMember): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_care_network_member (member_id, person_id, kind, role, full_name,
         linked_person_id, effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      m.memberId,
      m.personId,
      m.kind,
      m.role,
      'name' in m.who ? m.who.name : null,
      'personId' in m.who ? m.who.personId : null,
      m.effectiveFrom,
      m.recordedAt,
      m.recordedBy,
    );
}

/** The latest Primary Caregiver version: which member it names, if one was ever set. */
export async function latestPrimaryCaregiver(
  db: D1Database,
  personId: string,
): Promise<{ version: number; memberId: string } | null> {
  return db
    .prepare(
      `SELECT version, member_id AS memberId FROM registry_primary_caregiver_version
        WHERE person_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(personId)
    .first<{ version: number; memberId: string }>();
}

export function primaryCaregiverStatement(
  db: D1Database,
  personId: string,
  fact: RecordedFact & { version: number; memberId: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_primary_caregiver_version (person_id, version, member_id,
         effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      fact.version,
      fact.memberId,
      fact.effectiveFrom,
      fact.recordedAt,
      fact.recordedBy,
    );
}

/** The end of a member of the Care Network. */
export function memberEndStatement(
  db: D1Database,
  memberId: string,
  fact: RecordedFact,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_care_network_member_end (member_id, effective_from, recorded_at,
         recorded_by)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(memberId, fact.effectiveFrom, fact.recordedAt, fact.recordedBy);
}

/** The numbers in use of a contact holder, as a JSON array, in the order they were added. */
const numbersInUse = (holder: string) => `(
  SELECT json_group_array(number) FROM (
    SELECT n.number FROM registry_contact_number n
     WHERE n.number_id NOT IN (SELECT number_id FROM registry_contact_number_end) AND ${holder}
     ORDER BY n.effective_from, n.recorded_at, n.rowid))`;

/** The Person a Caregiver `pm` is linked to, or who stands for them once merged away (#113). */
const LINKED_PERSON = standingIdOf('person', 'pm.linked_person_id');

/** What the Public Contract's Care Network contact are made from, for one Person. */
export interface CareNetworkContactRow {
  personId: string;
  numbersJson: string;
  caregiversInEffect: number;
  noCaregiverState: NoneFactRow['state'] | null;
  primaryName: string | null;
  primaryRole: CaregiverRole | null;
  primaryNumbersJson: string;
}

/**
 * Who to call about each of these Persons in scope (#16): their own numbers in use,
 * whether a Caregiver is recorded, and the Primary Caregiver in effect with their
 * numbers (a linked Caregiver's are their own Person's), in one query.
 */
export async function careNetworkContactRows(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<CareNetworkContactRow[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  // A linked Primary Caregiver's own numbers only when the caller reaches them (ADR-0009).
  const reach = personIdsInScope(scope);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId,
              ${numbersInUse('n.person_id = p.person_id AND n.member_id IS NULL')} AS numbersJson,
              (SELECT COUNT(*) FROM registry_care_network_member m
                WHERE m.person_id = p.person_id AND m.kind = 'caregiver'
                  AND m.member_id NOT IN (SELECT member_id FROM registry_care_network_member_end)
              ) AS caregiversInEffect,
              (SELECT nf.state FROM registry_none_fact_version nf
                WHERE nf.person_id = p.person_id AND nf.subject = 'caregiver'
                ORDER BY nf.version DESC LIMIT 1) AS noCaregiverState,
              COALESCE(pm.full_name, pi.full_name) AS primaryName, pm.role AS primaryRole,
              ${numbersInUse(`((pm.linked_person_id IS NULL AND n.member_id = pm.member_id)
                 OR (n.member_id IS NULL AND n.person_id = ${LINKED_PERSON}
                     AND n.person_id IN (${reach.sql})))`)}
                AS primaryNumbersJson
         FROM registry_person p ${CURRENT_FACTS}
         LEFT JOIN registry_primary_caregiver_version pv
           ON pv.person_id = p.person_id AND ${latest('registry_primary_caregiver_version', 'pv')}
         LEFT JOIN registry_care_network_member pm
           ON pm.member_id = pv.member_id
          AND pm.member_id NOT IN (SELECT member_id FROM registry_care_network_member_end)
         LEFT JOIN registry_person_identity_version pi
           ON pi.person_id = ${LINKED_PERSON}
          AND ${latest('registry_person_identity_version', 'pi')}
        WHERE ${batch.sql}`,
    )
    .bind(...reach.binds, ...batch.binds)
    .all<CareNetworkContactRow>();
  return results;
}
