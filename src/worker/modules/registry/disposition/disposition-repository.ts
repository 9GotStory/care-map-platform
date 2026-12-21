import type {
  DispositionBlocker,
  HeldRecords,
  ModuleConfirmation,
  ModuleHoldings,
  PolicyReference,
} from '@shared/schemas/data-disposition';
import type { Condition } from '../../../platform/condition';
import { personUnderHold } from '../../../platform/retention/retention-holds';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { DISPOSITION_STARTED } from '../people/person-operation';
import { latest } from '../people/person-repository';
import type { DuePerson } from './due-people';
import { HELD_COUNTS, heldBinds } from './held-records';

/** A review of a Person's disposition: what was found due, on the data as it was then. */
export interface Review {
  dispositionId: string;
  policy: PolicyReference;
  /** The counts of what the registry held, which must be the same when it is approved. */
  held: string;
  /** What each Module answered that it held, which must be the same too. */
  modules: ModuleHoldings[];
  reviewedAt: string;
  reviewedBy: string;
}

/** The last review of each of these Persons who has one: a later one replaces those before it. */
export async function lastReviews(
  db: D1Database,
  personIds: readonly string[],
): Promise<Map<string, Review>> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId, disposition_id AS dispositionId, policy_id AS policyId,
              policy_version AS version, held, module_holdings AS modules, reviewed_at AS reviewedAt,
              reviewed_by AS reviewedBy
         FROM registry_disposition_review
        WHERE person_id IN (SELECT value FROM json_each(?))
        ORDER BY reviewed_at, rowid`,
    )
    .bind(JSON.stringify(personIds))
    .all<
      Omit<Review, 'policy' | 'modules'> & PolicyReference & { personId: string; modules: string }
    >();
  return new Map(
    results.map(({ personId, policyId, version, modules, ...review }) => [
      personId,
      {
        ...review,
        policy: { policyId, version },
        modules: JSON.parse(modules) as ModuleHoldings[],
      },
    ]),
  );
}

export const reviewStatement = (
  db: D1Database,
  person: Pick<DuePerson, 'personId' | 'method'>,
  review: Review,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO registry_disposition_review (disposition_id, person_id, policy_id,
         policy_version, method, held, module_holdings, reviewed_at, reviewed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      review.dispositionId,
      person.personId,
      review.policy.policyId,
      review.policy.version,
      person.method,
      review.held,
      JSON.stringify(review.modules),
      review.reviewedAt,
      review.reviewedBy,
    );

/** What keeps a Person's disposition from starting, each asked of the database. */
const blockers = (personId: string): Record<DispositionBlocker, Condition> => ({
  retention_hold: personUnderHold(personId),
  // Ended or not: the row still names them, and their Person would lose who cared for them.
  named_in_care_network: {
    sql: `EXISTS (SELECT 1 FROM registry_care_network_member WHERE linked_person_id = ?)`,
    binds: [personId],
  },
  person_merge: {
    sql: `EXISTS (SELECT 1 FROM registry_alias
                   WHERE subject_kind = 'person' AND ? IN (alias_id, standing_id))`,
    binds: [personId],
  },
});

/** Everything that keeps the Person's disposition from starting now. */
export async function blockedBy(db: D1Database, personId: string): Promise<DispositionBlocker[]> {
  const asked = Object.entries(blockers(personId)) as [DispositionBlocker, Condition][];
  const row = await db
    .prepare(`SELECT ${asked.map(([name, { sql }]) => `(${sql}) AS ${name}`).join(', ')}`)
    .bind(...asked.flatMap(([, { binds }]) => binds))
    .first<Record<DispositionBlocker, number>>();
  // Whatever could not be told counts as in the way.
  return asked.map(([name]) => name).filter((name) => row?.[name] !== 0);
}

/**
 * The approval that starts a disposition. It holds only while nothing about the Person has
 * changed since the review and nothing stands in the way: otherwise its ID is left empty,
 * which the database refuses.
 */
export function approvalStatement(
  db: D1Database,
  personId: string,
  review: Pick<Review, 'dispositionId' | 'held'>,
  /** Whether every Module still holds what it did at the review. */
  modulesUnchanged: Condition,
  approved: { at: string; by: string },
): D1PreparedStatement {
  const inTheWay = Object.values(blockers(personId));
  return db
    .prepare(
      `INSERT INTO registry_disposition_approval (disposition_id, person_id, approved_at, approved_by)
       SELECT CASE WHEN ${HELD_COUNTS} = ? AND ${modulesUnchanged.sql} AND NOT (${inTheWay
         .map(({ sql }) => `(${sql})`)
         .join(' OR ')}) THEN ? END, ?, ?, ?`,
    )
    .bind(
      ...heldBinds(personId),
      review.held,
      ...modulesUnchanged.binds,
      ...inTheWay.flatMap(({ binds }) => binds),
      review.dispositionId,
      personId,
      approved.at,
      approved.by,
    );
}

/** What it would dispose of, or whether it may start, changed first; this one is not saved. */
export const CHANGED_MEANWHILE: ExpectedRefusal = {
  matches: /NOT NULL constraint failed: registry_disposition_approval\.disposition_id/,
  code: 'CONSEQUENCES_CHANGED',
  message: 'What this would dispose of has changed; read it again',
};

/** Two approvals at once: the second finds the first already written. */
export const ALREADY_STARTED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_disposition_approval\./,
  ...DISPOSITION_STARTED,
};

/** A Person whose disposition has started and is not complete. */
export interface UnderwayPerson {
  dispositionId: string;
  personId: string;
  fullName: string;
  startedAt: string;
}

/** Everyone whose disposition is under way, the first started first, or the one named. */
export async function underwayPeople(db: D1Database, personId?: string): Promise<UnderwayPerson[]> {
  const { results } = await db
    .prepare(
      `SELECT s.disposition_id AS dispositionId, s.person_id AS personId,
              i.full_name AS fullName, s.approved_at AS startedAt
         FROM registry_disposition_approval s
         JOIN registry_person_identity_version i
           ON i.person_id = s.person_id AND ${latest('registry_person_identity_version', 'i')}
        WHERE NOT EXISTS (SELECT 1 FROM registry_disposition_record d
                           WHERE d.disposition_id = s.disposition_id)
          ${personId === undefined ? '' : 'AND s.person_id = ?'}
        ORDER BY s.approved_at, s.rowid`,
    )
    .bind(...(personId === undefined ? [] : [personId]))
    .all<UnderwayPerson>();
  return results;
}

/** What a Disposition Record says was done. */
export interface CompletedDisposition {
  policy: PolicyReference;
  method: DuePerson['method'];
  disposed: HeldRecords;
  modules: ModuleConfirmation[];
  reviewedBy: string;
  approvedBy: string;
  startedAt: string;
  completedAt: string;
}

/** How many Disposition Records are answered at most, the latest first. */
const RECORDS_LIMIT = 200;

/** The Disposition Records: never whom each is about, which is still personal data. */
export async function completedDispositions(db: D1Database): Promise<CompletedDisposition[]> {
  const { results } = await db
    .prepare(
      `SELECT r.policy_id AS policyId, r.policy_version AS version, r.method, d.disposed,
              d.confirmations, r.reviewed_by AS reviewedBy, s.approved_by AS approvedBy,
              s.approved_at AS startedAt, d.completed_at AS completedAt
         FROM registry_disposition_record d
         JOIN registry_disposition_approval s ON s.disposition_id = d.disposition_id
         JOIN registry_disposition_review r ON r.disposition_id = d.disposition_id
        ORDER BY d.completed_at DESC, d.rowid DESC
        LIMIT ?`,
    )
    .bind(RECORDS_LIMIT)
    .all<
      Omit<CompletedDisposition, 'policy' | 'disposed' | 'modules'> &
        PolicyReference & { disposed: string; confirmations: string }
    >();
  return results.map(({ policyId, version, disposed, confirmations, ...record }) => ({
    ...record,
    policy: { policyId, version },
    disposed: JSON.parse(disposed) as HeldRecords,
    modules: JSON.parse(confirmations) as ModuleConfirmation[],
  }));
}

/**
 * The Disposition Record, which opens the final step to the deletions that follow it in the
 * same change. When `ready` no longer holds its ID is left empty, which the database refuses.
 */
export const recordStatement = (
  db: D1Database,
  { dispositionId }: Pick<UnderwayPerson, 'dispositionId'>,
  ready: Condition,
  done: { disposed: HeldRecords; modules: readonly ModuleConfirmation[]; at: string },
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO registry_disposition_record (disposition_id, person_id, disposed,
         confirmations, completed_at)
       SELECT CASE WHEN ${ready.sql} THEN s.disposition_id END, s.person_id, ?, ?, ?
         FROM registry_disposition_approval s WHERE s.disposition_id = ?`,
    )
    .bind(
      ...ready.binds,
      JSON.stringify(done.disposed),
      JSON.stringify(done.modules),
      done.at,
      dispositionId,
    );
