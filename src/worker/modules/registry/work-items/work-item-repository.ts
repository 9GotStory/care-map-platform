import { REGISTRY_MODULE } from '@shared/modules/registry';
import { POSSIBLE_DUPLICATE_PERSON, type WorkItemOrigin } from '@shared/schemas/data-quality';
import type { ItemOutcome, PairOutcome } from '@shared/schemas/work-queues';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { startedForAny } from '../disposition/disposition-started';
import { idsLeadingTo, standingIdOf } from '../aliases/alias-repository';
import { pairInOrder } from '../duplicates/not-same-mark';
import {
  CURRENT_FACTS,
  CURRENT_HOME,
  dwellingOfResidence,
  LIVES_THERE_NOW,
} from '../people/person-repository';

/** The Dwelling an item `w` is about, or the one that stands for it once merged away (#113). */
const ITS_DWELLING = standingIdOf('dwelling', 'w.subject_id');

/**
 * The Persons `p` an item `w` is about: the Person it names, whatever their status, or
 * everyone living at its Dwelling now.
 */
export const PEOPLE_ABOUT = `
  FROM registry_person p ${CURRENT_FACTS} ${CURRENT_HOME}
 WHERE p.person_id IN (SELECT w.subject_id
                       UNION SELECT ever.person_id FROM registry_residence_version ever
                              WHERE ever.dwelling_id IN ${idsLeadingTo('dwelling', ITS_DWELLING)})
   AND (w.subject_kind = 'person' OR (${dwellingOfResidence('home')} = ${ITS_DWELLING} AND ${LIVES_THERE_NOW}))`;

/** The Person ID a possible duplicate `w` may be; the one who may be them is its subject. */
export const MAY_BE = `json_extract(w.evidence, '$[0].reference.personId')`;

/** What an item is about: a Person or a Dwelling, by its permanent ID. */
export interface WorkItemSubject {
  kind: 'person' | 'dwelling';
  id: string;
}

/** The record in another system a value came from, where one exists (GLOSSARY: Source Record). */
export interface SourceRecord {
  system: string;
  recordId: string;
}

/** One thing an item was raised on: the owner's own reference, read by nobody else. */
export interface WorkItemEvidence {
  reference: Readonly<Record<string, string | number | null>>;
  sourceRecord: SourceRecord | null;
}

/** A Data Quality Review item to raise, as the Module that owns its type states it. */
export interface RaisedItem {
  itemId: string;
  ownerModuleId: string;
  itemType: string;
  itemTypeVersion: number;
  subject: WorkItemSubject;
  origin: WorkItemOrigin;
  evidence: readonly WorkItemEvidence[];
  /** The values it questions: while they are unchanged, a confirmed item is not raised again. */
  valuesKey: string;
  opened: { at: string; by: string };
}

/** Every ID the subject of a `new` item was recorded under, by what the subject is. */
const SUBJECT_IDS = {
  person: idsLeadingTo('person', 'new.subject_id'),
  dwelling: idsLeadingTo('dwelling', 'new.subject_id'),
} as const satisfies Record<WorkItemSubject['kind'], string>;

/**
 * Raising a Data Quality Review item: it decides nothing and changes no value (GLOSSARY).
 * It writes nothing while an item of the same type about the same subject is open, under its
 * own ID or one merged into it, or when these very values were already confirmed as they
 * stand (story 44), so never put it last in a change whose event describes another statement.
 */
export function raiseItemStatement(db: D1Database, item: RaisedItem): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_work_item (item_id, queue, item_type, item_type_version,
         owner_module_id, subject_kind, subject_id, origin, evidence, values_key,
         opened_at, opened_by)
       SELECT new.item_id, 'data_quality_review', new.item_type, ?, new.owner_module_id,
              new.subject_kind, new.subject_id, ?, ?, new.values_key, ?, ?
         FROM (SELECT ? AS item_id, ? AS item_type, ? AS owner_module_id, ? AS subject_kind,
                      ? AS subject_id, ? AS values_key) new
        WHERE NOT EXISTS (
          SELECT 1 FROM registry_work_item w
            LEFT JOIN registry_work_item_resolution d ON d.item_id = w.item_id
           WHERE w.subject_kind = new.subject_kind
             AND w.subject_id IN ${SUBJECT_IDS[item.subject.kind]}
             AND w.owner_module_id = new.owner_module_id AND w.item_type = new.item_type
             AND (d.item_id IS NULL OR d.values_key = new.values_key))
          AND NOT (new.subject_kind = 'person' AND ${startedForAny('new.subject_id')})`,
    )
    .bind(
      item.itemTypeVersion,
      item.origin,
      JSON.stringify(item.evidence),
      item.opened.at,
      item.opened.by,
      item.itemId,
      item.itemType,
      item.ownerModuleId,
      item.subject.kind,
      item.subject.id,
      item.valuesKey,
    );
}

/** One Person of a pair, with the record in another system they came from, where one exists. */
export interface PairedPerson {
  personId: string;
  sourceRecord: SourceRecord | null;
}

/** A pair of Persons who may be the same individual, to raise for the office to decide. */
export interface RaisedPair {
  itemId: string;
  /** The one it is about, who carries the flag until the office decides (Spec #4 story 60). */
  person: PairedPerson;
  mayBe: PairedPerson;
  origin: WorkItemOrigin;
  opened: RaisedItem['opened'];
}

/** The SQL condition that these two columns name the Persons of `pair`, by any ID that leads to them. */
const namesPair = (one: string, other: string) => {
  const [first, second] = ['pair.first_id', 'pair.second_id'].map((id) =>
    idsLeadingTo('person', id),
  );
  return `((${one} IN ${first} AND ${other} IN ${second})
        OR (${one} IN ${second} AND ${other} IN ${first}))`;
};

/**
 * Raising a pair of possible duplicates (#14, #60): one item for each Person someone may be.
 * It merges nothing (ADR-0006). The pair is looked for by its two Persons under every ID that
 * leads to them, which `values_key`, written with the IDs of its day, cannot answer. It writes nothing while the same two are open, whichever was
 * named first, once they were marked as not the same Person (Spec #4 story 58), or once the
 * Data Disposition of either started, so never
 * put it last in a change whose event describes another statement.
 */
export function possibleDuplicateStatement(db: D1Database, pair: RaisedPair): D1PreparedStatement {
  const { itemId, person, mayBe, origin, opened } = pair;
  // Who they may be first, where MAY_BE reads it.
  const evidence: WorkItemEvidence[] = [mayBe, person].map(({ personId, sourceRecord }) => ({
    reference: { personId },
    sourceRecord,
  }));
  const inOrder = pairInOrder([person.personId, mayBe.personId]);
  const valuesKey = inOrder.join('|');
  return db
    .prepare(
      `INSERT INTO registry_work_item (item_id, queue, item_type, item_type_version,
         owner_module_id, subject_kind, subject_id, origin, evidence, values_key,
         opened_at, opened_by)
       SELECT ?, 'possible_duplicate', ?, ?, ?, 'person', ?, ?, ?, ?, ?, ?
         FROM (SELECT ? AS first_id, ? AS second_id) pair
        WHERE NOT EXISTS (
                SELECT 1 FROM registry_work_item w
                 WHERE w.queue = 'possible_duplicate' AND ${namesPair('w.subject_id', MAY_BE)}
                   AND NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d
                                    WHERE d.item_id = w.item_id))
          AND NOT EXISTS (
                SELECT 1 FROM registry_not_same_mark m
                 WHERE m.subject_kind = 'person' AND ${namesPair('m.first_id', 'm.second_id')})
          AND NOT ${startedForAny('pair.first_id, pair.second_id')}`,
    )
    .bind(
      itemId,
      POSSIBLE_DUPLICATE_PERSON.itemType,
      POSSIBLE_DUPLICATE_PERSON.version,
      REGISTRY_MODULE.moduleId,
      person.personId,
      origin,
      JSON.stringify(evidence),
      valuesKey,
      opened.at,
      opened.by,
      ...inOrder,
    );
}

/** The queues an item can be decided in, and how an item of each is resolved. */
interface OutcomeIn {
  data_quality_review: ItemOutcome;
  possible_duplicate: PairOutcome;
}

/** A queue decides its own items only. */
export type WorkItemQueue = keyof OutcomeIn;

/** An item as its resolution view is made from, with its decision if it has one. */
export interface WorkItemRow<Q extends WorkItemQueue = WorkItemQueue> {
  itemId: string;
  ownerModuleId: string;
  itemType: string;
  subjectKind: WorkItemSubject['kind'];
  subjectId: string;
  origin: WorkItemOrigin;
  evidenceJson: string;
  valuesKey: string;
  openedAt: string;
  openedBy: string;
  outcome: OutcomeIn[Q] | null;
  reason: string | null;
  operation: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
}

export async function findItem<Q extends WorkItemQueue>(
  db: D1Database,
  queue: Q,
  itemId: string,
): Promise<WorkItemRow<Q> | null> {
  return db
    .prepare(
      `SELECT w.item_id AS itemId, w.owner_module_id AS ownerModuleId, w.item_type AS itemType,
              w.subject_kind AS subjectKind, w.subject_id AS subjectId, w.origin,
              w.evidence AS evidenceJson, w.values_key AS valuesKey,
              w.opened_at AS openedAt, w.opened_by AS openedBy,
              d.outcome, d.reason, d.operation_action AS operation,
              d.decided_at AS decidedAt, d.decided_by AS decidedBy
         FROM registry_work_item w
         LEFT JOIN registry_work_item_resolution d ON d.item_id = w.item_id
        WHERE w.item_id = ? AND w.queue = ?`,
    )
    .bind(itemId, queue)
    .first<WorkItemRow<Q>>();
}

/** The Person IDs an item is about: the Person it names, or everyone living at its Dwelling now. */
export async function peopleAbout(db: D1Database, itemId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT people.person_id AS personId
         FROM registry_work_item w
         JOIN registry_person people ON people.person_id IN (SELECT p.person_id ${PEOPLE_ABOUT})
        WHERE w.item_id = ?`,
    )
    .bind(itemId)
    .all<{ personId: string }>();
  return results.map(({ personId }) => personId);
}

/**
 * Confirms an item as it stands. Written only while its Dwelling's address is the version
 * the reviewer was shown: otherwise the outcome is missing and the database refuses it,
 * in the same statement, so a correction made in between is never confirmed unseen.
 */
export function confirmationStatement(
  db: D1Database,
  confirmation: {
    itemId: string;
    version: number | null;
    /** The values confirmed, as `RaisedItem.valuesKey` writes them. */
    valuesKey: string;
    reason: string;
    at: string;
    by: string;
  },
): D1PreparedStatement {
  const { itemId, version, valuesKey, reason, at, by } = confirmation;
  return db
    .prepare(
      `INSERT INTO registry_work_item_resolution (item_id, outcome, reason, values_key,
         decided_at, decided_by)
       SELECT w.item_id,
              CASE WHEN (SELECT MAX(a.version) FROM registry_dwelling_address_version a
                          WHERE w.subject_kind = 'dwelling' AND a.dwelling_id = w.subject_id) IS ?
                   THEN 'confirmed' END,
              ?, ?, ?, ?
         FROM registry_work_item w WHERE w.item_id = ?`,
    )
    .bind(version, reason, valuesKey, at, by, itemId);
}

/** Records that a named operation, committed in the same batch, resolved an item (story 42). */
export function resolvedByStatement(
  db: D1Database,
  resolution: {
    itemId: string;
    outcome: Exclude<ItemOutcome, 'confirmed'> | PairOutcome;
    operation: { action: string; reference: string };
    reason: string;
    at: string;
    by: string;
  },
): D1PreparedStatement {
  const { itemId, outcome, operation, reason, at, by } = resolution;
  return db
    .prepare(
      `INSERT INTO registry_work_item_resolution (item_id, outcome, reason, operation_action,
         operation_reference, decided_at, decided_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(itemId, outcome, reason, operation.action, operation.reference, at, by);
}

/** Whether any item was ever raised about this Dwelling. */
export async function hasItemAbout(db: D1Database, dwellingId: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS found FROM registry_work_item
        WHERE subject_kind = 'dwelling' AND subject_id = ? LIMIT 1`,
    )
    .bind(dwellingId)
    .first<{ found: number }>();
  return row !== null;
}

/** Someone decided the item first; their decision stands (story 18). */
export const ALREADY_DECIDED = {
  code: 'ITEM_ALREADY_DECIDED',
  message: 'The item was already decided',
} as const;

/** The record changed since the reviewer was shown it (story 11). */
export const VALUES_CHANGED = {
  code: 'VALUES_CHANGED',
  message: 'The record changed since it was shown',
} as const;

/** The same two, when the database finds them as the decision is written. */
export const DECISION_REFUSALS: ExpectedRefusal[] = [
  { matches: /UNIQUE constraint failed: registry_work_item_resolution\./, ...ALREADY_DECIDED },
  {
    matches: /NOT NULL constraint failed: registry_work_item_resolution\.outcome/,
    ...VALUES_CHANGED,
  },
];
