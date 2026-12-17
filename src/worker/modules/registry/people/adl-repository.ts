import { ADL_CRITERIA_BY_VERSION, ADL_MAX_SCORE } from '@shared/modules/adl-criteria';
import type { StoredAdlDataSource } from '@shared/schemas/adl';
import type { RecordedRow } from './person-repository';
import type { MembershipChange, MembershipVersion, ScoredAssessment } from './adl';

/**
 * The registry's ADL Assessments and the memberships that follow them (#15): reads
 * of the Current Assessment and the membership versions, and the rows a new
 * assessment writes. Every table is append-only.
 */

/**
 * The Current Assessment of the Person whose ID is the SQL expression `personId`:
 * the one carried out last that is not recorded in error, never the one entered
 * last (GLOSSARY). Assessments carried out on the same day are told apart by the
 * order they were recorded in. Every assessment entered on screen is confirmed.
 */
export const currentAssessmentIdOf = (personId: string) => `(
  SELECT x.assessment_id FROM registry_adl_assessment x
   WHERE x.person_id = ${personId}
     AND x.assessment_id NOT IN (SELECT assessment_id FROM registry_adl_assessment_error)
   ORDER BY x.carried_out_on DESC, x.recorded_at DESC, x.rowid DESC LIMIT 1)`;

/** Every score an ADL Assessment can have. */
const SCORES = Array.from({ length: ADL_MAX_SCORE + 1 }, (_, score) => score);

/**
 * The Dependency Level the Current Assessment `ca` gives, or which way there is none, as
 * adlStateOf tells it: worked out from the same criteria, so that a query can filter and count by it.
 */
export const DEPENDENCY_LEVEL = `CASE
  WHEN ca.assessment_id IS NULL THEN 'not_assessed'
  ${Object.values(ADL_CRITERIA_BY_VERSION)
    .flatMap(({ version, levelOf }) =>
      SCORES.map(
        (score) =>
          `WHEN ca.criteria_version = '${version}' AND ca.total_score = ${score} THEN '${levelOf(score)}'`,
      ),
    )
    .join(' ')}
  ELSE 'unknown' END`;

export interface AssessmentRow extends ScoredAssessment {
  assessmentId: string;
  recordedAt: string;
  recordedBy: string;
}

export async function currentAssessment(
  db: D1Database,
  personId: string,
): Promise<AssessmentRow | null> {
  return db
    .prepare(
      `SELECT assessment_id AS assessmentId, total_score AS totalScore,
              criteria_version AS criteriaVersion, carried_out_on AS carriedOutOn,
              recorded_at AS recordedAt, recorded_by AS recordedBy
         FROM registry_adl_assessment WHERE assessment_id = ${currentAssessmentIdOf('?')}`,
    )
    .bind(personId)
    .first<AssessmentRow>();
}

/** How many ADL Assessments the Person has, counted or not. */
export async function assessmentCount(db: D1Database, personId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM registry_adl_assessment WHERE person_id = ?')
    .bind(personId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** One ADL Assessment of a Person's history, as recorded. */
export interface HistoryRow extends AssessmentRow {
  assessor: string;
  assessorKind: AssessorRow['kind'];
  dataSource: StoredAdlDataSource;
  /** 1 for the Current Assessment. */
  isCurrent: number;
  /** Why it was marked recorded in error, by whom and when; null for one that counts. */
  errorReason: string | null;
  errorRecordedAt: string | null;
  errorRecordedBy: string | null;
}

/** Every ADL Assessment of the Person, the one carried out last first. */
export async function assessmentHistory(db: D1Database, personId: string): Promise<HistoryRow[]> {
  const { results } = await db
    .prepare(
      `SELECT a.assessment_id AS assessmentId, a.total_score AS totalScore,
              a.criteria_version AS criteriaVersion, a.carried_out_on AS carriedOutOn,
              a.assessor, a.assessor_kind AS assessorKind, a.data_source AS dataSource,
              a.recorded_at AS recordedAt, a.recorded_by AS recordedBy,
              a.assessment_id = ${currentAssessmentIdOf('a.person_id')} AS isCurrent,
              e.reason AS errorReason, e.recorded_at AS errorRecordedAt,
              e.recorded_by AS errorRecordedBy
         FROM registry_adl_assessment a
         LEFT JOIN registry_adl_assessment_error e ON e.assessment_id = a.assessment_id
        WHERE a.person_id = ?
        ORDER BY a.carried_out_on DESC, a.recorded_at DESC, a.rowid DESC`,
    )
    .bind(personId)
    .all<HistoryRow>();
  return results;
}

/** Every version of the Person's Vulnerability Memberships. */
export async function membershipVersions(
  db: D1Database,
  personId: string,
): Promise<(MembershipVersion & RecordedRow)[]> {
  const { results } = await db
    .prepare(
      `SELECT vulnerability_group AS vulnerabilityGroup, version, state,
              effective_from AS effectiveFrom, recorded_at AS recordedAt,
              recorded_by AS recordedBy
         FROM registry_vulnerability_membership_version WHERE person_id = ?
        ORDER BY vulnerability_group, version`,
    )
    .bind(personId)
    .all<MembershipVersion & RecordedRow>();
  return results;
}

/** Who assessed: an account by its User ID, or a person named as written. */
export type AssessorRow = { kind: 'account'; userId: string } | { kind: 'named'; name: string };

/** An ADL Assessment as it is written: by whom and when it was recorded. */
export interface NewAssessment extends ScoredAssessment {
  assessmentId: string;
  personId: string;
  assessor: AssessorRow;
  dataSource: StoredAdlDataSource;
  recordedAt: string;
  recordedBy: string;
}

export function assessmentStatement(db: D1Database, a: NewAssessment): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_adl_assessment (assessment_id, person_id, carried_out_on, assessor,
         assessor_kind, data_source, criteria_version, total_score, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      a.assessmentId,
      a.personId,
      a.carriedOutOn,
      a.assessor.kind === 'account' ? a.assessor.userId : a.assessor.name,
      a.assessor.kind,
      a.dataSource,
      a.criteriaVersion,
      a.totalScore,
      a.recordedAt,
      a.recordedBy,
    );
}

/** A membership version, with the assessment that is its source. */
export function membershipStatement(
  db: D1Database,
  personId: string,
  assessmentId: string,
  change: MembershipChange,
  recorded: { at: string; by: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_vulnerability_membership_version (person_id, vulnerability_group,
         version, state, assessment_id, effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      change.vulnerabilityGroup,
      change.version,
      change.state,
      assessmentId,
      change.effectiveFrom,
      recorded.at,
      recorded.by,
    );
}

/** The mark that an ADL Assessment was recorded in error, and why. */
export function errorStatement(
  db: D1Database,
  assessmentId: string,
  reason: string,
  recorded: { at: string; by: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_adl_assessment_error (assessment_id, reason, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(assessmentId, reason, recorded.at, recorded.by);
}
