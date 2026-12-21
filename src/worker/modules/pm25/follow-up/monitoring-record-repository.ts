import type { FollowUpResult, Referral, ScreeningAnswer } from '@shared/schemas/pm25-follow-up';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import type { EpisodeStatus } from '../episodes/episode-repository';
import type { MonitoringRecord } from './follow-up-state';

/*
 * A record that was corrected no longer stands: the correction does, as a record of its own
 * that names the one it corrects. Each line of corrections begins with an original record, to
 * which the first recorder and a referral's outcome belong.
 */

/** The record of this line that nothing has corrected. */
const standsSql = (alias: string) =>
  `NOT EXISTS (SELECT 1 FROM pm25_monitoring_correction s WHERE s.corrects_record_id = ${alias}.record_id)`;

/** Whether an outcome was recorded for a referral of the line that begins with this record. */
const outcomeInLineSql = (original: string) =>
  `EXISTS (SELECT 1 FROM pm25_referral_outcome o
            WHERE o.record_id = ${original}
               OR o.record_id IN (SELECT record_id FROM pm25_monitoring_correction
                                   WHERE original_record_id = ${original}))`;

/**
 * Every Monitoring Record of an episode that stands, whoever it is about: a caller keeps those of
 * its own reach. Each carries who first recorded it, and takes effect as corrected.
 */
export async function monitoringRecordsIn(
  db: D1Database,
  episodeId: string,
): Promise<MonitoringRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT m.person_id AS personId, m.channel, m.result, m.effective_at AS effectiveAt,
              f.entered_at AS enteredAt, f.entered_by AS enteredBy,
              f.service_unit_id AS serviceUnitId,
              r.record_id IS NOT NULL AND NOT ${outcomeInLineSql('f.record_id')} AS referralPending
         FROM pm25_monitoring_record m
         LEFT JOIN pm25_monitoring_correction k ON k.record_id = m.record_id
         JOIN pm25_monitoring_record f ON f.record_id = coalesce(k.original_record_id, m.record_id)
         LEFT JOIN pm25_referral r ON r.record_id = m.record_id
        WHERE m.episode_id = ? AND ${standsSql('m')}`,
    )
    .bind(episodeId)
    .all<Omit<MonitoringRecord, 'referralPending'> & { referralPending: 0 | 1 }>();
  return results.map((row) => ({ ...row, referralPending: row.referralPending === 1 }));
}

/** A Monitoring Record as it is written: its ID, its episode, and what was done. */
export type NewMonitoringRecord = Omit<MonitoringRecord, 'referralPending'> & {
  recordId: string;
  episodeId: string;
  /** The declared lists it was chosen from; null for an attempt that reached nobody. */
  listsVersion: string | null;
};

/** What a follow-up that reached the Person gave and asked, each in the order it was chosen. */
export interface FollowUpContent {
  advice: readonly string[];
  measures: readonly string[];
  screening: {
    version: string;
    answers: readonly { item: string; answer: ScreeningAnswer }[];
  } | null;
}

export function monitoringRecordStatement(
  db: D1Database,
  record: NewMonitoringRecord,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_monitoring_record (record_id, episode_id, person_id, channel, result,
         effective_at, entered_at, entered_by, service_unit_id, lists_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      record.recordId,
      record.episodeId,
      record.personId,
      record.channel,
      record.result,
      record.effectiveAt,
      record.enteredAt,
      record.enteredBy,
      record.serviceUnitId,
      record.listsVersion,
    );
}

/** What the record holds besides how and when: advice, measures and screening answers. */
export function contentStatements(
  db: D1Database,
  recordId: string,
  { advice, measures, screening }: FollowUpContent,
): D1PreparedStatement[] {
  const chosen = (table: string, codes: readonly string[]) =>
    codes.map((code, position) =>
      db
        .prepare(`INSERT INTO ${table} (record_id, code, position) VALUES (?, ?, ?)`)
        .bind(recordId, code, position),
    );
  return [
    ...chosen('pm25_monitoring_advice', advice),
    ...chosen('pm25_monitoring_measure', measures),
    ...(screening?.answers ?? []).map(({ item, answer }, position) =>
      db
        .prepare(
          `INSERT INTO pm25_screening_answer (record_id, screening_version, item, answer, position)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(recordId, screening?.version, item, answer, position),
    ),
  ];
}

export function referralStatement(
  db: D1Database,
  recordId: string,
  referral: Referral,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_referral (record_id, destination_service_unit_id, destination_other)
       VALUES (?, ?, ?)`,
    )
    .bind(
      recordId,
      referral.kind === 'service_unit' ? referral.serviceUnitId : null,
      referral.kind === 'other' ? referral.description : null,
    );
}

/** That this record corrects that one, and why. */
export function correctionStatement(
  db: D1Database,
  correction: {
    recordId: string;
    correctsRecordId: string;
    originalRecordId: string;
    reason: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_monitoring_correction (record_id, corrects_record_id, original_record_id,
         reason)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(
      correction.recordId,
      correction.correctsRecordId,
      correction.originalRecordId,
      correction.reason,
    );
}

/** A follow-up a referral's outcome or a correction is recorded against, and where it stands. */
export interface FollowUpInLine {
  recordId: string;
  personId: string;
  episodeId: string;
  episodeStatus: EpisodeStatus;
  /** When its episode was confirmed, and closed; null while it is open. */
  episodeDecidedAt: string | null;
  episodeClosedAt: string | null;
  effectiveAt: string;
  /** Where it referred the Person, if it did. */
  referral: { serviceUnitId: string | null; other: string | null } | null;
  /** Whether a correction has put it right since, so that it no longer stands. */
  corrected: boolean;
  /** The first record of its line. */
  originalRecordId: string;
  /** Whether a referral of its line already has its outcome. */
  outcomeRecorded: boolean;
}

export async function followUpInLine(
  db: D1Database,
  recordId: string,
): Promise<FollowUpInLine | null> {
  const row = await db
    .prepare(
      `SELECT m.record_id AS recordId, m.person_id AS personId, m.episode_id AS episodeId,
              e.status AS episodeStatus, e.decided_at AS episodeDecidedAt,
              e.closed_at AS episodeClosedAt, m.effective_at AS effectiveAt,
              r.record_id IS NOT NULL AS referred,
              r.destination_service_unit_id AS referralServiceUnitId,
              r.destination_other AS referralOther, NOT ${standsSql('m')} AS corrected,
              coalesce(k.original_record_id, m.record_id) AS originalRecordId,
              ${outcomeInLineSql('coalesce(k.original_record_id, m.record_id)')} AS outcomeRecorded
         FROM pm25_monitoring_record m
         JOIN pm25_episode e ON e.episode_id = m.episode_id
         LEFT JOIN pm25_monitoring_correction k ON k.record_id = m.record_id
         LEFT JOIN pm25_referral r ON r.record_id = m.record_id
        WHERE m.record_id = ?`,
    )
    .bind(recordId)
    .first<
      Omit<FollowUpInLine, 'referral' | 'corrected' | 'outcomeRecorded'> & {
        referred: 0 | 1;
        referralServiceUnitId: string | null;
        referralOther: string | null;
        corrected: 0 | 1;
        outcomeRecorded: 0 | 1;
      }
    >();
  if (!row) return null;
  const { referred, referralServiceUnitId, referralOther, ...rest } = row;
  return {
    ...rest,
    referral:
      referred === 1 ? { serviceUnitId: referralServiceUnitId, other: referralOther } : null,
    corrected: row.corrected === 1,
    outcomeRecorded: row.outcomeRecorded === 1,
  };
}

export function referralOutcomeStatement(
  db: D1Database,
  recordId: string,
  outcome: { outcome: string; listsVersion: string } & RecordedMoment,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_referral_outcome (record_id, outcome, lists_version, effective_at,
         entered_at, entered_by, service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      recordId,
      outcome.outcome,
      outcome.listsVersion,
      outcome.effectiveAt,
      outcome.enteredAt,
      outcome.enteredBy,
      outcome.serviceUnitId,
    );
}

/** What one record of a line holds: what stands, or what a correction replaced. */
export interface FollowUpValues extends FollowUpContent {
  channel: MonitoringRecord['channel'];
  result: FollowUpResult;
  effectiveAt: string;
  referral: { serviceUnitId: string | null; other: string | null } | null;
}

/** What became of a referral, and whether it was recorded once the episode had closed. */
export type ReferralOutcomeEntry = RecordedMoment & { outcome: string | null; afterClose: boolean };

/** One follow-up of a Person as their history shows it: the record that stands, and its line. */
export interface FollowUpEntry {
  /** The record that stands. */
  recordId: string;
  episodeId: string;
  episodeName: string | null;
  /** Whether its episode is open still: only then may it be corrected here. */
  episodeOpen: boolean;
  values: FollowUpValues;
  /** Who first recorded it, and when it took effect as it stands. */
  recorded: RecordedMoment;
  outcome: ReferralOutcomeEntry | null;
  /** Each correction of the line, the first first, with what it replaced. */
  corrections: { reason: string; corrected: RecordedMoment; replaced: FollowUpValues }[];
}

interface HistoryRow {
  recordId: string;
  episodeId: string;
  episodeName: string | null;
  episodeOpen: 0 | 1;
  channel: MonitoringRecord['channel'];
  result: FollowUpResult;
  effectiveAt: string;
  enteredAt: string;
  enteredBy: string;
  serviceUnitId: string | null;
  correctsRecordId: string | null;
  reason: string | null;
  referred: 0 | 1;
  referralServiceUnitId: string | null;
  referralOther: string | null;
  outcome: string | null;
  outcomeEffectiveAt: string | null;
  outcomeEnteredAt: string | null;
  outcomeEnteredBy: string | null;
  outcomeServiceUnitId: string | null;
  outcomeAfterClose: 0 | 1;
  advice: string;
  measures: string;
  screeningVersion: string | null;
  answers: string;
}

const momentOf = ({ effectiveAt, enteredAt, enteredBy, serviceUnitId }: HistoryRow) => ({
  effectiveAt,
  enteredAt,
  enteredBy,
  serviceUnitId,
});

const valuesOf = (row: HistoryRow): FollowUpValues => ({
  channel: row.channel,
  result: row.result,
  effectiveAt: row.effectiveAt,
  advice: JSON.parse(row.advice) as string[],
  measures: JSON.parse(row.measures) as string[],
  screening:
    row.screeningVersion === null
      ? null
      : {
          version: row.screeningVersion,
          answers: JSON.parse(row.answers) as { item: string; answer: ScreeningAnswer }[],
        },
  referral:
    row.referred === 1
      ? { serviceUnitId: row.referralServiceUnitId, other: row.referralOther }
      : null,
});

const outcomeOf = (row: HistoryRow): ReferralOutcomeEntry | null =>
  row.outcomeEffectiveAt === null || row.outcomeEnteredAt === null || row.outcomeEnteredBy === null
    ? null
    : {
        outcome: row.outcome,
        effectiveAt: row.outcomeEffectiveAt,
        enteredAt: row.outcomeEnteredAt,
        enteredBy: row.outcomeEnteredBy,
        serviceUnitId: row.outcomeServiceUnitId,
        afterClose: row.outcomeAfterClose === 1,
      };

/** Every follow-up of a Person, in every episode, as it stands: the latest first. */
export async function followUpHistoryOf(
  db: D1Database,
  personId: string,
): Promise<FollowUpEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT m.record_id AS recordId, m.episode_id AS episodeId, e.name AS episodeName,
              e.status = 'confirmed' AS episodeOpen, m.channel, m.result, m.effective_at AS effectiveAt,
              m.entered_at AS enteredAt, m.entered_by AS enteredBy,
              m.service_unit_id AS serviceUnitId,
              k.corrects_record_id AS correctsRecordId, k.reason,
              r.record_id IS NOT NULL AS referred,
              r.destination_service_unit_id AS referralServiceUnitId,
              r.destination_other AS referralOther,
              o.outcome, o.effective_at AS outcomeEffectiveAt, o.entered_at AS outcomeEnteredAt,
              o.entered_by AS outcomeEnteredBy, o.service_unit_id AS outcomeServiceUnitId,
              coalesce(o.entered_at > e.closed_at, 0) AS outcomeAfterClose,
              (SELECT json_group_array(code) FROM
                 (SELECT code FROM pm25_monitoring_advice
                   WHERE record_id = m.record_id ORDER BY position)) AS advice,
              (SELECT json_group_array(code) FROM
                 (SELECT code FROM pm25_monitoring_measure
                   WHERE record_id = m.record_id ORDER BY position)) AS measures,
              (SELECT screening_version FROM pm25_screening_answer
                WHERE record_id = m.record_id LIMIT 1) AS screeningVersion,
              (SELECT json_group_array(json_object('item', item, 'answer', answer)) FROM
                 (SELECT item, answer FROM pm25_screening_answer
                   WHERE record_id = m.record_id ORDER BY position)) AS answers
         FROM pm25_monitoring_record m
         JOIN pm25_episode e ON e.episode_id = m.episode_id
         LEFT JOIN pm25_monitoring_correction k ON k.record_id = m.record_id
         LEFT JOIN pm25_referral r ON r.record_id = m.record_id
         LEFT JOIN pm25_referral_outcome o ON o.record_id = r.record_id
        WHERE m.person_id = ?`,
    )
    .bind(personId)
    .all<HistoryRow>();
  const byId = new Map(results.map((row) => [row.recordId, row]));
  const corrected = new Set(results.flatMap(({ correctsRecordId }) => correctsRecordId ?? []));
  /** The line that ends with this record, the original first. */
  const lineOf = (row: HistoryRow): HistoryRow[] => {
    const earlier = row.correctsRecordId === null ? undefined : byId.get(row.correctsRecordId);
    return earlier ? [...lineOf(earlier), row] : [row];
  };
  return results
    .filter(({ recordId }) => !corrected.has(recordId))
    .map((standing) => {
      const line = lineOf(standing);
      const original = line[0] ?? standing;
      return {
        recordId: standing.recordId,
        episodeId: standing.episodeId,
        episodeName: standing.episodeName,
        episodeOpen: standing.episodeOpen === 1,
        values: valuesOf(standing),
        recorded: { ...momentOf(original), effectiveAt: standing.effectiveAt },
        outcome: line.map(outcomeOf).find((outcome) => outcome !== null) ?? null,
        corrections: line.slice(1).map((row, index) => ({
          reason: row.reason ?? '',
          corrected: momentOf(row),
          replaced: valuesOf(line[index] ?? row),
        })),
      };
    })
    .toSorted(
      (a, b) =>
        b.recorded.effectiveAt.localeCompare(a.recorded.effectiveAt) ||
        b.recorded.enteredAt.localeCompare(a.recorded.enteredAt),
    );
}

/** A record by its ID, as far as telling a repeated save from another follow-up turns on it. */
export async function recordById(
  db: D1Database,
  recordId: string,
): Promise<Pick<
  NewMonitoringRecord,
  'episodeId' | 'personId' | 'channel' | 'result' | 'enteredBy'
> | null> {
  return db
    .prepare(
      `SELECT episode_id AS episodeId, person_id AS personId, channel, result,
              entered_by AS enteredBy
         FROM pm25_monitoring_record WHERE record_id = ?`,
    )
    .bind(recordId)
    .first();
}

/** A correction by its ID: the record it corrects and who made it, as far as telling a repeated save apart turns on it. */
export async function correctionById(
  db: D1Database,
  recordId: string,
): Promise<{ correctsRecordId: string | null; personId: string; enteredBy: string } | null> {
  return db
    .prepare(
      `SELECT k.corrects_record_id AS correctsRecordId, m.person_id AS personId,
              m.entered_by AS enteredBy
         FROM pm25_monitoring_record m
         LEFT JOIN pm25_monitoring_correction k ON k.record_id = m.record_id
        WHERE m.record_id = ?`,
    )
    .bind(recordId)
    .first();
}
