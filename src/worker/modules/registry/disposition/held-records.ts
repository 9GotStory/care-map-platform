import { HELD_KINDS, type HeldKind, type HeldRecords } from '@shared/schemas/data-disposition';

/** The rows of one registry table about a Person. */
interface HeldRows {
  table: string;
  kind: HeldKind;
  /** Which rows of the table, as `x`, are about the Person, whose ID is its one bind. */
  about: string;
}

const of = (kind: HeldKind, table: string): HeldRows => ({
  table,
  kind,
  about: 'x.person_id = ?',
});

/** Rows that end or mark a row of another table, which names the Person. */
const through = (kind: HeldKind, table: string, marked: string, key: string): HeldRows => ({
  table,
  kind,
  about: `x.${key} IN (SELECT ${key} FROM ${marked} WHERE person_id = ?)`,
});

/** Whether the Work Item `item` is about the Person: its subject, or who the subject may be (#60). */
const itemAbout = (item: string) =>
  `${item}.subject_kind = 'person'
   AND ? IN (${item}.subject_id, json_extract(${item}.evidence, '$[0].reference.personId'))`;

/**
 * Every row the registry holds about a Person, in an order the foreign keys allow deleting them
 * in. The same rows are refused once a disposition starts, and may be deleted only by its final
 * step, by the triggers of migration 0035: a table added here brings its own.
 */
const HELD: readonly HeldRows[] = [
  {
    table: 'registry_work_item_resolution',
    kind: 'work_items',
    about: `x.item_id IN (SELECT w.item_id FROM registry_work_item w WHERE ${itemAbout('w')})`,
  },
  { table: 'registry_work_item', kind: 'work_items', about: itemAbout('x') },
  {
    table: 'registry_not_same_mark',
    kind: 'work_items',
    about: "x.subject_kind = 'person' AND ? IN (x.first_id, x.second_id)",
  },
  of('statuses', 'registry_temporary_reason_end'),
  of('statuses', 'registry_temporary_reason'),
  of('health', 'registry_membership_request'),
  through('care', 'registry_transfer_outcome', 'registry_transfer_request', 'request_id'),
  of('care', 'registry_transfer_request'),
  through('care', 'registry_supporting_care_unit_end', 'registry_supporting_care_unit', 'entry_id'),
  of('care', 'registry_supporting_care_unit'),
  through('contact', 'registry_contact_number_end', 'registry_contact_number', 'number_id'),
  of('contact', 'registry_contact_number'),
  through('health', 'registry_device_dependency_end', 'registry_device_dependency', 'entry_id'),
  of('health', 'registry_device_dependency'),
  of('care', 'registry_none_fact_version'),
  of('care', 'registry_primary_caregiver_version'),
  through('care', 'registry_care_network_member_end', 'registry_care_network_member', 'member_id'),
  of('care', 'registry_care_network_member'),
  of('health', 'registry_vulnerability_membership_version'),
  through('health', 'registry_adl_assessment_error', 'registry_adl_assessment', 'assessment_id'),
  of('health', 'registry_adl_assessment'),
  of('residence', 'registry_residence_end'),
  of('residence', 'registry_residence_version'),
  of('care', 'registry_care_responsibility_version'),
  of('identity', 'registry_national_id_answer_version'),
  of('identity', 'registry_recorded_age_version'),
  of('identity', 'registry_person_identity_version'),
  of('statuses', 'registry_registration_status_version'),
  of('statuses', 'registry_vital_status_version'),
  of('identity', 'registry_person'),
];

/**
 * How many rows each table holds about the Person, as a JSON array. Every table is append-only,
 * so the same counts mean that nothing about the Person has changed. Its binds are `heldBinds`.
 */
export const HELD_COUNTS = `json_array(${HELD.map(
  ({ table, about }) => `(SELECT COUNT(*) FROM ${table} x WHERE ${about})`,
).join(', ')})`;

export const heldBinds = (personId: string): string[] => HELD.map(() => personId);

/** How many rows each table holds about the Person now. */
export async function heldCounts(db: D1Database, personId: string): Promise<string> {
  const row = await db
    .prepare(`SELECT ${HELD_COUNTS} AS held`)
    .bind(...heldBinds(personId))
    .first<{ held: string }>();
  return row?.held ?? '';
}

/** The same counts by kind, as a person is told them. */
export function heldRecords(counts: string): HeldRecords {
  const perTable = JSON.parse(counts) as number[];
  return Object.fromEntries(
    HELD_KINDS.map((kind) => [
      kind,
      HELD.reduce(
        (total, rows, index) => (rows.kind === kind ? total + (perTable[index] ?? 0) : total),
        0,
      ),
    ]),
  ) as HeldRecords;
}

/** Deletes every row about the Person: the database allows it only within the final step. */
export const deleteHeldStatements = (db: D1Database, personId: string): D1PreparedStatement[] =>
  HELD.map(({ table, about }) =>
    db.prepare(`DELETE FROM ${table} AS x WHERE ${about}`).bind(personId),
  );
