import {
  positionOf,
  type DateOfBirth,
  type DwellingLocation,
  type LocationState,
  type NameTitle,
  type NewDwelling,
  type NoNationalIdReason,
  type RecordedAgeSource,
  type RegisterPerson,
  type RegistrationStatus,
  type Sex,
  type VitalStatus,
} from '@shared/schemas/person';
import { fullNameOf, nameSortKey, type PersonName } from '@shared/modules/person-name';
import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { standingIdOf, stands } from '../aliases/alias-repository';
import type { ScoredAssessment } from './adl';
import { assessmentStatement, currentAssessmentIdOf, membershipStatement } from './adl-repository';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { Condition } from '../../../platform/condition';
import type {
  CurrentMembership,
  MedicalDeviceEntry,
  PageRequest,
  PersonDeviceEntries,
  PersonDwelling,
  PersonDwellingLocation,
  PersonIdPage,
  PersonMemberships,
  PersonResponsibleUnit,
  PersonState,
  PersonStatuses,
  PrimaryResponsibleUnit,
} from '../public-contract';

/**
 * The registry's Persons (#12): registration writes, and reads with the
 * Organization Scope applied inside the query (ADR-0009), never afterwards.
 */

export type { Condition };

/** Who recorded a fact, when, and from what source. Registration facts take effect then. */
export interface Recorded {
  at: string;
  by: string;
  source: string;
}

/** The SQL condition that keeps a query to the Persons in scope, on the responsibility row `c`. */
export function inScope(scope: OrganizationScope): Condition {
  if (scope.kind === 'geographic-scope') return { sql: '1 = 1', binds: [] };
  const ofUnits = {
    sql: 'c.primary_service_unit_id IN (SELECT value FROM json_each(?))',
    binds: [JSON.stringify(scope.serviceUnitIds)],
  };
  if (scope.villageCodes.length === 0) return ofUnits;
  // Whoever lives now in a village a bounded grant reaches, whichever unit they are with (#115).
  return {
    sql: `(${ofUnits.sql} OR c.person_id IN (
      SELECT granted.person_id FROM registry_residence_version granted
        JOIN registry_dwelling_address_version granted_at
          ON granted_at.dwelling_id = ${dwellingOfResidence('granted')}
         AND ${latest('registry_dwelling_address_version', 'granted_at', 'dwelling_id')}
       WHERE granted_at.village_code IN (SELECT value FROM json_each(?))
         AND ${residenceInEffect('granted')}))`,
    binds: [...ofUnits.binds, JSON.stringify(scope.villageCodes)],
  };
}

/** A version row is the latest one of its thing: for a table aliased `alias`, keyed by `key`. */
export const latest = (table: string, alias: string, key = 'person_id') =>
  `${alias}.version = (SELECT MAX(version) FROM ${table} WHERE ${key} = ${alias}.${key})`;

/**
 * The Residence row `alias` is the one the Person lives at now: their latest, unless it
 * ended with no other beginning, as a confirmed death ends it (#21).
 */
export const residenceInEffect = (alias: string) =>
  `${latest('registry_residence_version', alias)}
   AND NOT EXISTS (SELECT 1 FROM registry_residence_end ended
                    WHERE ended.person_id = ${alias}.person_id AND ended.version = ${alias}.version)`;

/** The current Care Responsibility `c` of the Person `p`: the Organization Scope is applied on it. */
const CURRENT_RESPONSIBILITY = `
  JOIN registry_care_responsibility_version c
    ON c.person_id = p.person_id AND ${latest('registry_care_responsibility_version', 'c')}`;

/**
 * A Person who lives where their Residence says now: Active and not Deceased (over
 * CURRENT_FACTS). One merged away is counted as the Canonical Person ID alone (#113).
 */
export const LIVES_THERE_NOW = `r.status = 'active' AND v.status <> 'deceased'
  AND ${stands('person', 'p.person_id')}`;

/** The latest version of each fact a person page header shows, joined on the Person `p`. */
export const CURRENT_FACTS = `
  JOIN registry_person_identity_version i
    ON i.person_id = p.person_id AND ${latest('registry_person_identity_version', 'i')}
  ${CURRENT_RESPONSIBILITY}
  JOIN registry_registration_status_version r
    ON r.person_id = p.person_id AND ${latest('registry_registration_status_version', 'r')}
  JOIN registry_vital_status_version v
    ON v.person_id = p.person_id AND ${latest('registry_vital_status_version', 'v')}
  LEFT JOIN registry_service_unit_version u
    ON u.service_unit_id = c.primary_service_unit_id
   AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
  LEFT JOIN registry_recorded_age_version ra
    ON ra.person_id = p.person_id AND ${latest('registry_recorded_age_version', 'ra')}`;

/**
 * The Dwelling a Residence row is of, or the one that stands for it once merged away (#113):
 * the Residence keeps the ID it was recorded with, and every reader follows it here.
 */
export const dwellingOfResidence = (residence: string) =>
  standingIdOf('dwelling', `${residence}.dwelling_id`);

/**
 * The Dwelling of the Person `p`'s Primary Residence `res`, or the one that stands for it
 * once merged away (#113): its current address `a`, and the village `vi` named in it with
 * its current name `vv`.
 */
export const PRIMARY_DWELLING = `
  JOIN registry_residence_version res
    ON res.person_id = p.person_id AND ${residenceInEffect('res')}
  JOIN registry_dwelling_address_version a
    ON a.dwelling_id = ${dwellingOfResidence('res')}
   AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
  JOIN registry_village vi ON vi.code = a.village_code
  JOIN registry_village_version vv
    ON vv.code = a.village_code AND ${latest('registry_village_version', 'vv', 'code')}`;

/** The Person `p`'s Residence `res` that meets a condition, if any: its address `a`, village `vi` and subdistrict `sv`. */
const villageOfResidence = (condition: string) => `
  LEFT JOIN registry_residence_version res
    ON res.person_id = p.person_id AND ${condition}
  LEFT JOIN registry_dwelling_address_version a
    ON a.dwelling_id = ${dwellingOfResidence('res')}
   AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
  LEFT JOIN registry_village vi ON vi.code = a.village_code
  LEFT JOIN registry_village_version vv
    ON vv.code = vi.code AND ${latest('registry_village_version', 'vv', 'code')}
  LEFT JOIN registry_subdistrict_version sv
    ON sv.code = vi.subdistrict_code AND ${latest('registry_subdistrict_version', 'sv', 'code')}`;

/**
 * Where the Person `p` lives now, if anywhere: their Dwelling's address `a`, its village
 * `vi` and its subdistrict `sv`.
 */
export const VILLAGE_IF_ANY = villageOfResidence(residenceInEffect('res'));

/**
 * The same of where the Person `p` lives or last lived: to tell who someone is, one who
 * died included (#14), never to say where they are.
 */
export const LAST_VILLAGE_IF_ANY = villageOfResidence(latest('registry_residence_version', 'res'));

/** The names a Dwelling's latest address `a` is shown with: its village and subdistrict. */
export const ADDRESS_NAMES = `
  JOIN registry_village vi ON vi.code = a.village_code
  JOIN registry_village_version vv
    ON vv.code = a.village_code AND ${latest('registry_village_version', 'vv', 'code')}
  JOIN registry_subdistrict_version sv
    ON sv.code = vi.subdistrict_code AND ${latest('registry_subdistrict_version', 'sv', 'code')}`;

/** An address as ADDRESS_COLUMNS reads it. */
export interface AddressRow {
  houseNumber: string;
  villageCode: string;
  villageNumber: number;
  villageName: string;
  subdistrictCode: string;
  subdistrictName: string;
  locationState: LocationState;
  accuracyMeters: number | null;
}

/** An address as a page shows it, over `a` and ADDRESS_NAMES. */
export const ADDRESS_COLUMNS = `a.house_number AS houseNumber, a.village_code AS villageCode,
  vi.village_number AS villageNumber, vv.name AS villageName,
  vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName,
  a.location_state AS locationState, a.accuracy_m AS accuracyMeters`;

/** The parts of a Person Name (#110); none of them for one recorded before it had parts. */
export interface NamePartsRow {
  nameTitle: NameTitle | null;
  givenName: string | null;
  familyName: string | null;
}

export const NAME_PARTS =
  'i.name_title AS nameTitle, i.given_name AS givenName, i.family_name AS familyName';

/** The parts as they were recorded, or null for a name recorded whole, which nothing splits. */
export const namePartsFrom = ({ nameTitle, givenName, familyName }: NamePartsRow) =>
  givenName === null ? null : { nameTitle, givenName, familyName };

export interface PersonRow extends NamePartsRow {
  personId: string;
  fullName: string;
  sex: Sex;
  birthDatePrecision: DateOfBirth['precision'];
  birthDate: string | null;
  recordedAgeYears: number | null;
  recordedAgeAsOf: string | null;
  recordedAgeSource: RecordedAgeSource | null;
  serviceUnitId: string | null;
  serviceUnitName: string | null;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
  identityRecordedAt: string;
  identityRecordedBy: string;
  /** The Care Responsibility version in effect: the next change of unit writes the one after. */
  careVersion: number;
  /** Since when that unit has been responsible, or nobody has. */
  careEffectiveFrom: string;
  careRecordedAt: string;
  careRecordedBy: string;
}

const PERSON_COLUMNS = `
  p.person_id AS personId, i.full_name AS fullName, ${NAME_PARTS}, i.sex,
  i.birth_date_precision AS birthDatePrecision, i.birth_date AS birthDate,
  ra.age_years AS recordedAgeYears, ra.as_of AS recordedAgeAsOf, ra.age_source AS recordedAgeSource,
  c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName,
  r.status AS registrationStatus, v.status AS vitalStatus,
  i.recorded_at AS identityRecordedAt, i.recorded_by AS identityRecordedBy,
  c.version AS careVersion, c.effective_from AS careEffectiveFrom, c.recorded_at AS careRecordedAt, c.recorded_by AS careRecordedBy`;

/** One Person as they stand now, only when in scope. */
export async function findPerson(
  db: D1Database,
  personId: string,
  scope: OrganizationScope,
): Promise<PersonRow | null> {
  const condition = inScope(scope);
  return db
    .prepare(
      `SELECT ${PERSON_COLUMNS} FROM registry_person p ${CURRENT_FACTS}
        WHERE p.person_id = ? AND ${condition.sql}`,
    )
    .bind(personId, ...condition.binds)
    .first<PersonRow>();
}

/** These Persons as they stand now, of those in scope, by name, in one query. */
export async function findPersons(
  db: D1Database,
  personIds: readonly string[],
  scope: OrganizationScope,
): Promise<PersonRow[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT ${PERSON_COLUMNS} FROM registry_person p ${CURRENT_FACTS}
        WHERE ${batch.sql} ORDER BY i.full_name, p.person_id`,
    )
    .bind(...batch.binds)
    .all<PersonRow>();
  return results;
}

/** The Person `p`'s current Residence `home`, if they have one. */
export const CURRENT_HOME = `
  LEFT JOIN registry_residence_version home
    ON home.person_id = p.person_id AND ${residenceInEffect('home')}`;

/** When a fact was recorded, and by whose User ID. */
export interface RecordedRow {
  recordedAt: string;
  recordedBy: string;
}

/** What the person page shows beyond its header, for a Person already found in scope. */
export interface PersonDetailsRows {
  assessment:
    ({ totalScore: number; criteriaVersion: string; carriedOutOn: string } & RecordedRow) | null;
  dwelling:
    | ({
        dwellingId: string;
        /** When the current Residence began, its Effective Time. */
        residenceFrom: string;
        residenceRecordedAt: string;
        residenceRecordedBy: string;
      } & AddressRow &
        RecordedRow)
    | null;
  nationalId: ({ noNumberReason: NoNationalIdReason } & RecordedRow) | null;
  /** Every Care Responsibility version, newest first: who was responsible from when, and why. */
  careHistory: CareHistoryRow[];
}

/** One Care Responsibility version: the unit (or none), from when, who recorded it and why. */
export interface CareHistoryRow {
  serviceUnitId: string | null;
  serviceUnitName: string | null;
  effectiveFrom: string;
  recordedBy: string;
  reason: string | null;
}

export async function personDetails(db: D1Database, personId: string): Promise<PersonDetailsRows> {
  const [assessment, dwelling, nationalId, care] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT total_score AS totalScore, criteria_version AS criteriaVersion,
                carried_out_on AS carriedOutOn, recorded_at AS recordedAt, recorded_by AS recordedBy
           FROM registry_adl_assessment WHERE assessment_id = ${currentAssessmentIdOf('?')}`,
      )
      .bind(personId),
    db
      .prepare(
        `SELECT a.dwelling_id AS dwellingId, ${ADDRESS_COLUMNS},
                res.effective_from AS residenceFrom, res.recorded_at AS residenceRecordedAt,
                res.recorded_by AS residenceRecordedBy,
                a.recorded_at AS recordedAt, a.recorded_by AS recordedBy
           FROM registry_residence_version res
           JOIN registry_dwelling_address_version a
             ON a.dwelling_id = ${dwellingOfResidence('res')}
            AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
           ${ADDRESS_NAMES}
          WHERE res.person_id = ? AND ${residenceInEffect('res')}`,
      )
      .bind(personId),
    db
      .prepare(
        `SELECT n.no_number_reason AS noNumberReason,
                n.recorded_at AS recordedAt, n.recorded_by AS recordedBy
           FROM registry_national_id_answer_version n
          WHERE n.person_id = ? AND ${latest('registry_national_id_answer_version', 'n')}`,
      )
      .bind(personId),
    db
      .prepare(
        `SELECT c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName,
                c.effective_from AS effectiveFrom, c.recorded_by AS recordedBy, c.reason
           FROM registry_care_responsibility_version c
           LEFT JOIN registry_service_unit_version u
             ON u.service_unit_id = c.primary_service_unit_id
            AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
          WHERE c.person_id = ?
          ORDER BY c.version DESC`,
      )
      .bind(personId),
  ]);
  const first = <T>(result: D1Result<Record<string, unknown>> | undefined) =>
    (result?.results[0] as T | undefined) ?? null;
  return {
    assessment: first(assessment),
    dwelling: first(dwelling),
    nationalId: first(nationalId),
    careHistory: (care?.results ?? []) as unknown as CareHistoryRow[],
  };
}

/** A Person's Residence: which version, at which Dwelling, since when, and until when if it ended. */
export interface LastResidence {
  version: number;
  dwellingId: string;
  effectiveFrom: string;
  endedFrom: string | null;
}

/** The Residence the Person lives at, or lived at last. */
export async function lastResidence(
  db: D1Database,
  personId: string,
): Promise<LastResidence | null> {
  return db
    .prepare(
      `SELECT res.version, ${dwellingOfResidence('res')} AS dwellingId,
              res.effective_from AS effectiveFrom, ended.effective_from AS endedFrom
         FROM registry_residence_version res
         LEFT JOIN registry_residence_end ended
           ON ended.person_id = res.person_id AND ended.version = res.version
        WHERE res.person_id = ? AND ${latest('registry_residence_version', 'res')}`,
    )
    .bind(personId)
    .first<LastResidence>();
}

/** A row of a people list: who, born when, and the village of their Primary Residence, if any. */
export interface ListedPersonRow {
  personId: string;
  fullName: string;
  birthDatePrecision: DateOfBirth['precision'];
  birthDate: string | null;
  recordedAgeYears: number | null;
  recordedAgeAsOf: string | null;
  serviceUnitId: string | null;
  serviceUnitName: string | null;
  villageCode: string | null;
  villageNumber: number | null;
  villageName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
  locationState: LocationState | null;
}

/** What registration records, with the IDs and derived facts the route has settled. */
export interface Registration {
  personId: string;
  /** The Dwelling the Person lives at: one that exists, or one created in the same batch first. */
  dwellingId: string;
  person: PersonName & Pick<RegisterPerson, 'sex' | 'dateOfBirth' | 'recordedAge' | 'nationalId'>;
  /** Their first ADL Assessment, or null when they were registered without one (#114). */
  assessment: (ScoredAssessment & { assessmentId: string }) | null;
  /** The group that assessment places them in, or null for none. */
  vulnerabilityGroup: VulnerabilityGroup | null;
  /** The Primary Responsible Unit, or null for Unassigned. */
  serviceUnitId: string | null;
  recorded: Recorded;
}

/** A location as its address-version columns: state, latitude, longitude, accuracy. */
function locationColumns(location: DwellingLocation | undefined) {
  const position = positionOf(location);
  if (location === undefined || position === undefined) return ['none', null, null, null];
  const accuracy = location.state === 'verified' ? location.accuracyMeters : null;
  return [location.state, position.latitude, position.longitude, accuracy];
}

/** The address version a new Dwelling starts with. */
export const FIRST_ADDRESS_VERSION = 1;

/** Every row a new Dwelling is created with: the Dwelling, and its first address version. */
export function newDwellingStatements(
  db: D1Database,
  dwellingId: string,
  dwelling: NewDwelling,
  recorded: Recorded,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        'INSERT INTO registry_dwelling (dwelling_id, created_at, created_by) VALUES (?, ?, ?)',
      )
      .bind(dwellingId, recorded.at, recorded.by),
    addressVersionStatement(db, dwellingId, FIRST_ADDRESS_VERSION, dwelling, recorded),
  ];
}

/** An address version of a Dwelling: its first, or the next one a Dwelling Correction writes. */
export function addressVersionStatement(
  db: D1Database,
  dwellingId: string,
  version: number,
  address: NewDwelling,
  recorded: Recorded,
): D1PreparedStatement {
  const { at, by, source } = recorded;
  return db
    .prepare(
      `INSERT INTO registry_dwelling_address_version (dwelling_id, version, house_number,
         village_code, location_state, latitude, longitude, accuracy_m,
         effective_from, recorded_at, recorded_by, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      dwellingId,
      version,
      address.houseNumber,
      address.villageCode,
      ...locationColumns(address.location),
      at,
      at,
      by,
      source,
    );
}

/** A Residence version: the Person's Primary Residence is this Dwelling from its effective time. */
export function residenceStatement(
  db: D1Database,
  personId: string,
  version: number,
  dwellingId: string,
  recorded: Recorded & { effectiveFrom: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_residence_version (person_id, version, dwelling_id,
         effective_from, recorded_at, recorded_by, source) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      version,
      dwellingId,
      recorded.effectiveFrom,
      recorded.at,
      recorded.by,
      recorded.source,
    );
}

const birthDateOf = (dateOfBirth: DateOfBirth): string | null =>
  dateOfBirth.precision === 'date'
    ? dateOfBirth.date
    : dateOfBirth.precision === 'year'
      ? String(dateOfBirth.year)
      : null;

/** Every row a registration writes, in one batch with its audit entry and event (BEH-048). */
export function registrationStatements(
  db: D1Database,
  registration: Registration,
): D1PreparedStatement[] {
  const { personId, dwellingId, person, assessment, vulnerabilityGroup, recorded } = registration;
  const { at, by, source } = recorded;
  const stamp = [at, at, by, source] as const;
  return [
    db
      .prepare(
        'INSERT INTO registry_person (person_id, registered_at, registered_by) VALUES (?, ?, ?)',
      )
      .bind(personId, at, by),
    db
      .prepare(
        `INSERT INTO registry_person_identity_version (person_id, version, full_name,
           name_title, given_name, family_name, name_sort_key, sex,
           birth_date_precision, birth_date, effective_from, recorded_at, recorded_by, source)
         VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        personId,
        fullNameOf(person),
        person.nameTitle ?? null,
        person.givenName,
        person.familyName ?? null,
        nameSortKey(person),
        person.sex,
        person.dateOfBirth.precision,
        birthDateOf(person.dateOfBirth),
        ...stamp,
      ),
    ...(person.recordedAge
      ? [
          db
            .prepare(
              `INSERT INTO registry_recorded_age_version (person_id, version, age_years, as_of, age_source,
                 recorded_at, recorded_by) VALUES (?, 1, ?, ?, ?, ?, ?)`,
            )
            .bind(
              personId,
              person.recordedAge.years,
              person.recordedAge.asOf,
              person.recordedAge.source,
              at,
              by,
            ),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO registry_national_id_answer_version (person_id, version, no_number_reason,
           effective_from, recorded_at, recorded_by, source) VALUES (?, 1, ?, ?, ?, ?, ?)`,
      )
      .bind(personId, person.nationalId.reason, ...stamp),
    residenceStatement(db, personId, 1, dwellingId, { ...recorded, effectiveFrom: at }),
    ...(assessment
      ? [
          assessmentStatement(db, {
            ...assessment,
            personId,
            assessor: { kind: 'account', userId: by },
            dataSource: 'registration',
            recordedAt: at,
            recordedBy: by,
          }),
        ]
      : []),
    ...(assessment && vulnerabilityGroup
      ? [
          membershipStatement(
            db,
            personId,
            assessment.assessmentId,
            {
              vulnerabilityGroup,
              version: 1,
              state: 'member',
              // The membership begins on the day its Current Assessment was carried out (Spec #1).
              effectiveFrom: assessment.carriedOutOn,
            },
            recorded,
          ),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO registry_care_responsibility_version (person_id, version,
           primary_service_unit_id, effective_from, recorded_at, recorded_by, source)
         VALUES (?, 1, ?, ?, ?, ?, ?)`,
      )
      .bind(personId, registration.serviceUnitId, ...stamp),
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
  ];
}

/**
 * One page of the Active, not Deceased Persons in scope whose Primary Residence is
 * in one of the villages (Public Contract, Persons by area), in Person ID order so
 * that paging is stable. One query, with the scope inside it.
 */
export async function personIdsInVillages(
  db: D1Database,
  scope: OrganizationScope,
  villageCodes: readonly string[],
  page: PageRequest,
): Promise<PersonIdPage> {
  const condition = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId
         FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
        WHERE ${LIVES_THERE_NOW}
          AND a.village_code IN (SELECT value FROM json_each(?))
          AND ${condition.sql}
        ORDER BY p.person_id
        LIMIT ? OFFSET ?`,
    )
    .bind(
      JSON.stringify(villageCodes),
      ...condition.binds,
      page.size + 1,
      (page.number - 1) * page.size,
    )
    .all<{ personId: string }>();
  return {
    personIds: results.slice(0, page.size).map((row) => row.personId),
    hasMore: results.length > page.size,
  };
}

/**
 * The latest Registration Status and Vital Status of each of these Persons who is
 * in scope (Public Contract, Person exists and is in an allowed state), in one
 * query. A Person outside the scope is left out, as one who never existed is.
 */
export async function personStatesOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonState[]> {
  if (personIds.length === 0) return [];
  const condition = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, r.status AS registrationStatus, v.status AS vitalStatus
         FROM registry_person p ${CURRENT_FACTS}
        WHERE p.person_id IN (SELECT value FROM json_each(?)) AND ${condition.sql}`,
    )
    .bind(JSON.stringify(personIds), ...condition.binds)
    .all<PersonState>();
  return results;
}

/**
 * The Primary Responsible Unit, or Unassigned: a missing unit is never shown as a
 * blank one or a default (ADR-0007).
 */
export function responsibleUnitOf(row: {
  serviceUnitId: string | null;
  serviceUnitName: string | null;
}): PrimaryResponsibleUnit {
  return row.serviceUnitId === null
    ? { kind: 'unassigned' }
    : { kind: 'unit', serviceUnitId: row.serviceUnitId, name: row.serviceUnitName ?? '' };
}

/** The SQL condition that keeps a batched query to these Persons, of those in scope. */
/** The Persons in the caller's scope, as a subquery of Person IDs to filter others by. */
export function personIdsInScope(scope: OrganizationScope) {
  const condition = inScope(scope);
  return {
    sql: `SELECT p.person_id FROM registry_person p ${CURRENT_FACTS} WHERE ${condition.sql}`,
    binds: condition.binds,
  };
}

export function inBatch(scope: OrganizationScope, personIds: readonly string[]) {
  const condition = inScope(scope);
  return {
    sql: `p.person_id IN (SELECT value FROM json_each(?)) AND ${condition.sql}`,
    binds: [JSON.stringify(personIds), ...condition.binds],
  };
}

/** The Person `p`'s Current Assessment `ca`, if they have one. */
export const CURRENT_ASSESSMENT = `
  LEFT JOIN registry_adl_assessment ca
    ON ca.assessment_id = ${currentAssessmentIdOf('p.person_id')}`;

/** What a Person's Medical Device Dependency is made from. */
export interface DeviceDependencyRow {
  personId: string;
  /** The devices in effect, as a JSON array, the one that began first first. */
  devicesJson: string;
  /** The latest No Device version's state, if one was ever recorded. */
  noDeviceState: 'none' | 'withdrawn' | null;
}

/** The columns of a DeviceDependencyRow beyond the Person `p`. */
export const DEVICE_COLUMNS = `(SELECT json_group_array(device) FROM (
                 SELECT d.device FROM registry_device_dependency d
                  WHERE d.person_id = p.person_id
                    AND d.entry_id NOT IN (SELECT entry_id FROM registry_device_dependency_end)
                  ORDER BY d.effective_from, d.recorded_at, d.rowid)) AS devicesJson,
              (SELECT n.state FROM registry_none_fact_version n
                WHERE n.person_id = p.person_id AND n.subject = 'device'
                ORDER BY n.version DESC LIMIT 1) AS noDeviceState`;

/**
 * What the registry holds of each of these Persons in scope about medical devices
 * (Public Contract, Medical Device Dependency), in one query.
 */
export async function deviceDependenciesOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<DeviceDependencyRow[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, ${DEVICE_COLUMNS}
         FROM registry_person p ${CURRENT_RESPONSIBILITY}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<DeviceDependencyRow>();
  return results;
}

/** Every device entry of each of these Persons in scope (Public Contract), the one that began first first. */
export async function deviceEntriesOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonDeviceEntries[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId,
              (SELECT json_group_array(json_object('entryId', entry_id, 'device', device,
                        'since', since, 'until', until)) FROM (
                 SELECT d.entry_id, d.device, d.effective_from AS since, e.effective_from AS until
                   FROM registry_device_dependency d
                   LEFT JOIN registry_device_dependency_end e ON e.entry_id = d.entry_id
                  WHERE d.person_id = p.person_id
                  ORDER BY d.effective_from, d.recorded_at, d.rowid)) AS entriesJson
         FROM registry_person p ${CURRENT_RESPONSIBILITY}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<{ personId: string; entriesJson: string }>();
  return results.map(({ personId, entriesJson }) => ({
    personId,
    entries: JSON.parse(entriesJson) as MedicalDeviceEntry[],
  }));
}

/** What the Public Contract's Person summary is made from, for one Person. */
export interface SummaryRow extends DeviceDependencyRow {
  fullName: string;
  birthDatePrecision: DateOfBirth['precision'];
  birthDate: string | null;
  recordedAgeYears: number | null;
  recordedAgeAsOf: string | null;
  villageCode: string | null;
  villageNumber: number | null;
  villageName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
  totalScore: number | null;
  criteriaVersion: string | null;
  carriedOutOn: string | null;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

/**
 * What the registry holds of each of these Persons in scope for a Person summary:
 * identity, the village of the Primary Residence, the Current Assessment, the
 * devices in effect and No Device, and both statuses, in one query.
 */
export async function summariesOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<SummaryRow[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName,
              i.birth_date_precision AS birthDatePrecision, i.birth_date AS birthDate,
              ra.age_years AS recordedAgeYears, ra.as_of AS recordedAgeAsOf,
              a.village_code AS villageCode, vi.village_number AS villageNumber,
              vv.name AS villageName, vi.subdistrict_code AS subdistrictCode,
              sv.name AS subdistrictName,
              ca.total_score AS totalScore, ca.criteria_version AS criteriaVersion,
              ca.carried_out_on AS carriedOutOn,
              r.status AS registrationStatus, v.status AS vitalStatus,
              ${DEVICE_COLUMNS}
         FROM registry_person p ${CURRENT_FACTS} ${VILLAGE_IF_ANY} ${CURRENT_ASSESSMENT}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<SummaryRow>();
  return results;
}

/**
 * The Dwelling of each of these Persons' Primary Residence, of those in scope
 * (Public Contract, Dwelling and location), in one query.
 */
export async function dwellingsOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonDwelling[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, a.dwelling_id AS dwellingId,
              a.house_number AS houseNumber, a.village_code AS villageCode,
              vi.village_number AS villageNumber, vv.name AS villageName,
              vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName,
              a.location_state AS locationState
         FROM registry_person p ${CURRENT_RESPONSIBILITY} ${PRIMARY_DWELLING}
         JOIN registry_subdistrict_version sv
           ON sv.code = vi.subdistrict_code
          AND ${latest('registry_subdistrict_version', 'sv', 'code')}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<PersonDwelling>();
  return results;
}

/** The location an address version holds, as the shared schema states it. */
export function locationOf(address: {
  locationState: LocationState;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
}): DwellingLocation {
  const { locationState, latitude, longitude, accuracyMeters } = address;
  if (locationState === 'none' || latitude === null || longitude === null) return { state: 'none' };
  // A verified location always has its accuracy (migration 0009); without one it is not verified.
  if (locationState === 'verified' && accuracyMeters !== null) {
    return { state: 'verified', latitude, longitude, accuracyMeters };
  }
  return { state: 'unverified', latitude, longitude };
}

/**
 * Where the Dwelling of each of these Persons' Primary Residence is, of those in scope
 * (Public Contract, Dwelling position), in one query.
 */
export async function dwellingLocationsOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonDwellingLocation[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, a.location_state AS locationState, a.latitude, a.longitude,
              a.accuracy_m AS accuracyMeters
         FROM registry_person p ${CURRENT_RESPONSIBILITY} ${PRIMARY_DWELLING}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<{ personId: string } & Parameters<typeof locationOf>[0]>();
  return results.map(({ personId, ...row }) => ({ personId, location: locationOf(row) }));
}

/**
 * The Primary Responsible Unit of each of these Persons in scope, or Unassigned
 * (Public Contract, Primary Responsible Unit), in one query.
 */
export async function responsibleUnitsOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonResponsibleUnit[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId,
              c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName
         FROM registry_person p ${CURRENT_FACTS}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<Pick<PersonRow, 'personId' | 'serviceUnitId' | 'serviceUnitName'>>();
  return results.map((row) => ({
    personId: row.personId,
    responsibleUnit: responsibleUnitOf(row),
  }));
}

/**
 * The Vulnerability Memberships each of these Persons in scope holds now
 * (Public Contract, memberships), in one query. A Person in scope who holds
 * none is answered with none, not left out.
 */
export async function membershipsOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonMemberships[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, m.vulnerability_group AS vulnerabilityGroup,
              -- When it began: the first version since it last ended, not the latest change.
              (SELECT MIN(b.effective_from) FROM registry_vulnerability_membership_version b
                WHERE b.person_id = m.person_id AND b.vulnerability_group = m.vulnerability_group
                  AND b.version > COALESCE(
                    (SELECT MAX(e.version) FROM registry_vulnerability_membership_version e
                      WHERE e.person_id = m.person_id
                        AND e.vulnerability_group = m.vulnerability_group
                        AND e.state = 'ended'), 0)) AS since
         FROM registry_person p ${CURRENT_RESPONSIBILITY}
         LEFT JOIN registry_vulnerability_membership_version m
           ON m.person_id = p.person_id AND m.state = 'member'
          AND m.version = (SELECT MAX(version) FROM registry_vulnerability_membership_version
                            WHERE person_id = m.person_id
                              AND vulnerability_group = m.vulnerability_group)
        WHERE ${batch.sql}
        ORDER BY p.person_id, m.vulnerability_group`,
    )
    .bind(...batch.binds)
    .all<{ personId: string } & { [K in keyof CurrentMembership]: CurrentMembership[K] | null }>();
  const byPerson = new Map<string, CurrentMembership[]>();
  for (const { personId, vulnerabilityGroup, since } of results) {
    const memberships = byPerson.get(personId) ?? [];
    if (vulnerabilityGroup !== null && since !== null) {
      memberships.push({ vulnerabilityGroup, since });
    }
    byPerson.set(personId, memberships);
  }
  return [...byPerson].map(([personId, memberships]) => ({ personId, memberships }));
}

/**
 * The latest Registration Status and Vital Status of each of these Persons in
 * scope, with when each took effect (Public Contract, latest Vital Status and
 * Registration Status), in one query.
 */
export async function latestStatusesOf(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<PersonStatuses[]> {
  if (personIds.length === 0) return [];
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId,
              r.status AS registrationStatus, r.effective_from AS registrationFrom,
              v.status AS vitalStatus, v.effective_from AS vitalFrom
         FROM registry_person p ${CURRENT_FACTS}
        WHERE ${batch.sql}`,
    )
    .bind(...batch.binds)
    .all<{
      personId: string;
      registrationStatus: RegistrationStatus;
      registrationFrom: string;
      vitalStatus: VitalStatus;
      vitalFrom: string;
    }>();
  return results.map((row) => ({
    personId: row.personId,
    registrationStatus: { status: row.registrationStatus, effectiveFrom: row.registrationFrom },
    vitalStatus: { status: row.vitalStatus, effectiveFrom: row.vitalFrom },
  }));
}
