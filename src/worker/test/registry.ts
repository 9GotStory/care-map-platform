import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { aliasStatements, type AliasKind } from '../modules/registry/aliases/alias-repository';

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
 * this name, whatever the one before it was. Test arrangement only, for tests of what
 * follows from a status: the operations themselves are #21's and #22's. Synthetic Data only (ADR-0018).
 */
export async function recordStatus(
  db: D1Database,
  fullName: string,
  change:
    | { kind: 'vital'; status: 'alive' | 'deceased' | 'unknown' }
    | {
        kind: 'registration';
        status: 'active' | 'inactive' | 'moved_out' | 'registered_in_error';
        reason?: string;
      },
): Promise<void> {
  // ADR-0008 gives every change of either status a reason; only the Registration
  // Status table has a column for one so far.
  const { table, reason } =
    change.kind === 'vital'
      ? { table: 'registry_vital_status_version', reason: { column: '', value: '', binds: [] } }
      : {
          table: 'registry_registration_status_version',
          reason: { column: 'reason, ', value: '?, ', binds: [change.reason ?? null] },
        };
  await db
    .prepare(
      `INSERT INTO ${table} (person_id, version, status, ${reason.column}effective_from, recorded_at, recorded_by, source)
       SELECT i.person_id,
              (SELECT MAX(version) FROM ${table} WHERE person_id = i.person_id) + 1,
              ?, ${reason.value}'2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00.000Z', 'test', 'test'
         FROM registry_person_identity_version i
        WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(change.status, ...reason.binds, fullName)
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

/**
 * Makes a Service Unit the Primary Responsible Unit of a Person inserted without one. Test
 * arrangement only. Synthetic Data only (ADR-0018).
 */
export async function recordResponsibleUnit(
  db: D1Database,
  personId: string,
  serviceUnitId: string,
): Promise<void> {
  const at = '2026-12-14T00:00:00.000Z';
  await db
    .prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source)
       VALUES (?, 2, ?, ?, ?, 'test', 'migration')`,
    )
    .bind(personId, serviceUnitId, at, at)
    .run();
}

/**
 * Records a Service Unit as a Supporting Care Unit of the Person of this name, ended
 * when `to` is given. Test arrangement only: the registry has no command for it until
 * what a Supporting Care Unit may see is decided (OI-52). Synthetic Data only.
 */
export async function recordSupportingCareUnit(
  db: D1Database,
  fullName: string,
  support: { serviceUnitId: string; from: string; to?: string; by: string },
): Promise<void> {
  const entryId = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO registry_supporting_care_unit (entry_id, person_id, service_unit_id,
           effective_from, recorded_at, recorded_by)
         SELECT ?, i.person_id, ?, ?, ?, ?
           FROM registry_person_identity_version i WHERE i.full_name = ? AND i.version = 1`,
      )
      .bind(entryId, support.serviceUnitId, support.from, support.from, support.by, fullName),
    ...(support.to === undefined
      ? []
      : [
          db
            .prepare(
              `INSERT INTO registry_supporting_care_unit_end (entry_id, effective_from,
                 recorded_at, recorded_by) VALUES (?, ?, ?, ?)`,
            )
            .bind(entryId, support.to, support.to, support.by),
        ]),
  ]);
}

/**
 * This name in the parts a registration takes, for a test about something else: its first word
 * is the given name, as it is written, so the Person is shown by the very same name.
 */
export function named(fullName: string): { givenName: string; familyName?: string } {
  const [givenName = '', ...family] = fullName.split(' ');
  return { givenName, ...(family.length > 0 && { familyName: family.join(' ') }) };
}

/**
 * Registers a Person, and registers them anyway when they are stopped as a possible
 * duplicate (#14): synthetic names are alike, and most tests are about something else.
 */
export async function registeringAnyway(
  attempt: (body: object) => Response | Promise<Response>,
  registration: object,
): Promise<Response> {
  const response = await attempt(registration);
  if (response.status !== 409) return response;
  const { error } = (await response.clone().json()) as {
    error: { code: string; details?: { seen: string } };
  };
  return error.code === 'POSSIBLE_DUPLICATE' && error.details
    ? attempt({ ...registration, registerAnyway: { seen: error.details.seen } })
    : response;
}

/** The ID of the Person of this name, or of the Dwelling they were registered at, as recorded. */
export async function recordedIdOf(
  db: D1Database,
  kind: AliasKind,
  fullName: string,
): Promise<string> {
  const id = await db
    .prepare(
      `SELECT ${kind === 'person' ? 'i.person_id' : 'r.dwelling_id'} AS id
         FROM registry_person_identity_version i
         LEFT JOIN registry_residence_version r ON r.person_id = i.person_id AND r.version = 1
        WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(fullName)
    .first<string>('id');
  if (id === null) throw new Error(`No ${kind} recorded for ${fullName}`);
  return id;
}

/**
 * Makes the Person ID of the first name an alias of the second's, or their Dwelling IDs, as a
 * merge will (#61, #63), and answers with the ID that stands. Test arrangement only: it merges
 * no fact. Synthetic Data only (ADR-0018).
 */
export async function mergeAway(
  db: D1Database,
  kind: AliasKind,
  mergedAway: string,
  standing: string,
): Promise<string> {
  const standingId = await recordedIdOf(db, kind, standing);
  await db.batch(
    aliasStatements(db, {
      kind,
      mergedAwayId: await recordedIdOf(db, kind, mergedAway),
      standingId,
      mergeId: crypto.randomUUID(),
      at: '2026-12-14T03:00:00.000Z',
      by: 'test',
    }),
  );
  return standingId;
}

/**
 * Leaves the national ID of the Person of this name with nothing still to answer, as entering
 * the number will. Test arrangement only: no number can be recorded yet (#13), and a
 * registration always answers with a reason. Synthetic Data only (ADR-0018).
 */
export async function withNationalIdEntered(db: D1Database, fullName: string): Promise<void> {
  const guard = await db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE name = 'registry_national_id_answer_version_no_delete'",
    )
    .first<{ sql: string }>();
  if (!guard) throw new Error('The append-only trigger is not there to put back');
  await db.batch([
    db.prepare('DROP TRIGGER registry_national_id_answer_version_no_delete'),
    db
      .prepare(
        `DELETE FROM registry_national_id_answer_version
          WHERE person_id = (SELECT person_id FROM registry_person_identity_version
                              WHERE full_name = ? AND version = 1)`,
      )
      .bind(fullName),
    db.prepare(guard.sql),
  ]);
}

/**
 * Gives the Person of this name a later ADL Assessment under criteria the registry does not
 * know, so that its result is Assessment Unknown (GLOSSARY). Test arrangement only: how one is
 * recorded is not decided (9GotStory/care-map#166). Synthetic Data only (ADR-0018).
 */
export async function withUnknownAssessment(db: D1Database, fullName: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO registry_adl_assessment (assessment_id, person_id, carried_out_on, assessor,
         data_source, criteria_version, total_score, recorded_at, recorded_by)
       SELECT ?, person_id, '2026-12-16', 'test', 'import', 'test-unregistered', 5,
              '2026-12-16T03:00:00.000Z', 'test'
         FROM registry_person_identity_version WHERE full_name = ? AND version = 1`,
    )
    .bind(crypto.randomUUID(), fullName)
    .run();
}

/**
 * Gives an Active Person, just registered, a row in every registry table that can hold one
 * about them, so that whatever must reach them all is seen to (#25). Test arrangement only:
 * some of these have no command yet. Synthetic Data only (ADR-0018).
 */
export async function mentionEverywhere(
  db: D1Database,
  personId: string,
  others: { personId: string; serviceUnitId: string; receivingServiceUnitId: string },
): Promise<void> {
  const at = '2026-11-02T00:00:00.000Z';
  const id = (what: string) => `${what}-${personId}`;
  const insert = (table: string, row: Record<string, string | number>) =>
    db
      .prepare(
        `INSERT INTO ${table} (${Object.keys(row).join(', ')})
         VALUES (${Object.keys(row)
           .map(() => '?')
           .join(', ')})`,
      )
      .bind(...Object.values(row));
  const recorded = { recorded_at: at, recorded_by: 'test' };
  const since = { effective_from: at, ...recorded };
  const evidence = (...personIds: string[]) =>
    JSON.stringify(personIds.map((one) => ({ reference: { personId: one }, sourceRecord: null })));
  const item = (itemId: string, subject: string, mayBe: string) =>
    insert('registry_work_item', {
      item_id: itemId,
      queue: 'possible_duplicate',
      item_type: 'test',
      item_type_version: 1,
      owner_module_id: 'registry',
      subject_kind: 'person',
      subject_id: subject,
      origin: 'automatic_check',
      evidence: evidence(mayBe, subject),
      values_key: itemId,
      opened_at: at,
      opened_by: 'test',
    });
  const decided = (itemId: string) =>
    insert('registry_work_item_resolution', {
      item_id: itemId,
      outcome: 'confirmed',
      reason: 'ข้อมูลสมมติ',
      values_key: itemId,
      decided_at: at,
      decided_by: 'test',
    });
  const assessment = await db
    .prepare('SELECT assessment_id FROM registry_adl_assessment WHERE person_id = ?')
    .bind(personId)
    .first<string>('assessment_id');
  const assessmentId = assessment ?? '';
  const [firstId = '', secondId = ''] = [personId, others.personId].sort();
  const reason = { module_id: 'test', event_reference: 'EVENT-SYN' };
  await db.batch([
    insert('registry_recorded_age_version', {
      person_id: personId,
      version: 1,
      age_years: 80,
      as_of: '2026-11-02',
      age_source: 'test',
      ...recorded,
    }),
    insert('registry_supporting_care_unit', {
      entry_id: id('support'),
      person_id: personId,
      service_unit_id: others.serviceUnitId,
      ...since,
    }),
    insert('registry_supporting_care_unit_end', { entry_id: id('support'), ...since }),
    insert('registry_transfer_request', {
      request_id: id('transfer'),
      person_id: personId,
      sequence: 1,
      current_service_unit_id: others.serviceUnitId,
      receiving_service_unit_id: others.receivingServiceUnitId,
      requesting_service_unit_id: others.serviceUnitId,
      reason: 'ข้อมูลสมมติ',
      requested_at: at,
      requested_by: 'test',
    }),
    insert('registry_transfer_outcome', {
      request_id: id('transfer'),
      outcome: 'rejected',
      reason: 'ข้อมูลสมมติ',
      decided_at: at,
      decided_by: 'test',
    }),
    insert('registry_care_network_member', {
      member_id: id('member'),
      person_id: personId,
      kind: 'caregiver',
      role: 'child',
      linked_person_id: others.personId,
      ...since,
    }),
    insert('registry_care_network_member_end', { member_id: id('member'), ...since }),
    insert('registry_primary_caregiver_version', {
      person_id: personId,
      version: 1,
      member_id: id('member'),
      ...since,
    }),
    insert('registry_contact_number', {
      number_id: id('number'),
      person_id: personId,
      member_id: id('member'),
      number: '0812345629',
      ...since,
    }),
    insert('registry_contact_number_end', { number_id: id('number'), ...since }),
    insert('registry_none_fact_version', {
      person_id: personId,
      subject: 'device',
      version: 1,
      state: 'none',
      ...since,
    }),
    insert('registry_device_dependency', {
      entry_id: id('device'),
      person_id: personId,
      device: 'air_mattress',
      ...since,
    }),
    insert('registry_device_dependency_end', { entry_id: id('device'), ...since }),
    insert('registry_membership_request', {
      request_id: id('request'),
      person_id: personId,
      vulnerability_group: 'bed_bound',
      module_id: 'test',
      outcome: 'granted',
      assessment_id: assessmentId,
      requested_at: at,
      requested_by: 'test',
    }),
    insert('registry_adl_assessment_error', {
      assessment_id: assessmentId,
      reason: 'ข้อมูลสมมติ',
      ...recorded,
    }),
    insert('registry_residence_end', { person_id: personId, version: 1, ...since }),
    insert('registry_temporary_reason', { person_id: personId, ...reason, ...since }),
    insert('registry_temporary_reason_end', {
      person_id: personId,
      ...reason,
      reason: 'ข้อมูลสมมติ',
      ...since,
    }),
    // One about them, and one about someone else who may be them.
    item(id('about'), personId, others.personId),
    decided(id('about')),
    item(id('maybe'), others.personId, personId),
    decided(id('maybe')),
    insert('registry_not_same_mark', {
      subject_kind: 'person',
      first_id: firstId,
      second_id: secondId,
      reason: 'ข้อมูลสมมติ',
      decided_at: at,
      decided_by: 'test',
    }),
  ]);
}

/**
 * Starts a Person's Data Disposition, as its review and approval would, whether or not they are
 * due (#25). Test arrangement only, for what every Module must then refuse.
 */
export async function startDisposition(db: D1Database, fullName: string): Promise<void> {
  const personId = await recordedIdOf(db, 'person', fullName);
  const at = '2026-12-01T00:00:00.000Z';
  await db.batch([
    db
      .prepare(
        `INSERT INTO registry_disposition_review (disposition_id, person_id, policy_id,
           policy_version, method, held, module_holdings, reviewed_at, reviewed_by)
         VALUES (?, ?, 'test', 'test', 'permanent_deletion', '[]', '[]', ?, 'reviewer')`,
      )
      .bind(`disposition-${personId}`, personId, at),
    db
      .prepare(
        `INSERT INTO registry_disposition_approval (disposition_id, person_id, approved_at,
           approved_by) VALUES (?, ?, ?, 'approver')`,
      )
      .bind(`disposition-${personId}`, personId, at),
  ]);
}

/**
 * Puts subdistricts into registry master data past the application, which adds none outside the
 * Geographic Scope. Test arrangement only: master data is append-only, so they stay for the rest
 * of the test file. Synthetic Data only (ADR-0018).
 */
export async function holdSubdistricts(
  db: D1Database,
  subdistricts: readonly { code: string; name: string }[],
): Promise<void> {
  await db.batch(
    subdistricts.flatMap(({ code, name }) => [
      db.prepare('INSERT INTO registry_subdistrict (code) VALUES (?)').bind(code),
      db
        .prepare(
          `INSERT INTO registry_subdistrict_version (code, version, name, effective_from, recorded_at, recorded_by)
           VALUES (?, 1, ?, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', 'test')`,
        )
        .bind(code, name),
    ]),
  );
}
