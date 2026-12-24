import { registryEndingSchema, type RegistryEnding } from '@shared/schemas/pm25-monitoring';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import { ENDED_BY_REGISTRY } from './ended-enrollment-repository';

/** An end somebody recorded, with the reason they gave. */
type EndedByHand = RecordedMoment & { reason: string };

/** An end that followed from what the registry said of the Person: nobody recorded it (#52). */
type EndedByRegistry = Pick<RecordedMoment, 'effectiveAt' | 'enteredAt'> & {
  because: RegistryEnding;
};

/** A Person under Individual Monitoring (GLOSSARY), now or before. */
export interface Enrollment {
  enrollmentId: string;
  criteriaVersion: string;
  /** The device entry cited as the confirmed health reason; what it says stays in the registry. */
  reasonEntryId: string;
  started: RecordedMoment;
  /** When and why it ended; null while the Module follows the Person. */
  ended: EndedByHand | EndedByRegistry | null;
}

/** The only kind of registry fact the criteria declared so far accept. */
const DEVICE_ENTRY = 'medical_device_dependency';

interface EnrollmentRow {
  enrollmentId: string;
  criteriaVersion: string;
  reasonEntryId: string;
  startedAt: string;
  startEnteredAt: string;
  startedBy: string;
  startServiceUnitId: string | null;
  endedAt: string | null;
  endEnteredAt: string | null;
  endedBy: string | null;
  endServiceUnitId: string | null;
  endReason: string | null;
}

/** A row that ended has all of these, as the table checks; one that did not has none. */
function endOf(row: EnrollmentRow): Enrollment['ended'] {
  const { endedAt, endEnteredAt, endedBy, endReason } = row;
  if (endedAt === null || endEnteredAt === null || endedBy === null || endReason === null) {
    return null;
  }
  const when = { effectiveAt: endedAt, enteredAt: endEnteredAt };
  if (endedBy === ENDED_BY_REGISTRY)
    return { ...when, because: registryEndingSchema.parse(endReason) };
  return {
    ...when,
    enteredBy: endedBy,
    serviceUnitId: row.endServiceUnitId,
    reason: endReason,
  };
}

/** Every enrollment of the Person, the latest first. */
export async function enrollmentsOf(db: D1Database, personId: string): Promise<Enrollment[]> {
  const { results } = await db
    .prepare(
      `SELECT enrollment_id AS enrollmentId, criteria_version AS criteriaVersion,
              reason_reference AS reasonEntryId, started_at AS startedAt,
              start_entered_at AS startEnteredAt, started_by AS startedBy,
              start_service_unit_id AS startServiceUnitId, ended_at AS endedAt,
              end_entered_at AS endEnteredAt, ended_by AS endedBy,
              end_service_unit_id AS endServiceUnitId, end_reason AS endReason
         FROM pm25_enrollment
        WHERE person_id = ?
        ORDER BY started_at DESC, start_entered_at DESC`,
    )
    .bind(personId)
    .all<EnrollmentRow>();
  return results.map((row) => ({
    enrollmentId: row.enrollmentId,
    criteriaVersion: row.criteriaVersion,
    reasonEntryId: row.reasonEntryId,
    started: {
      effectiveAt: row.startedAt,
      enteredAt: row.startEnteredAt,
      enteredBy: row.startedBy,
      serviceUnitId: row.startServiceUnitId,
    },
    ended: endOf(row),
  }));
}

/** Who is under Individual Monitoring now, wherever they live and whatever their state. */
export async function monitoredNow(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(
      'SELECT person_id AS personId FROM pm25_enrollment WHERE ended_at IS NULL ORDER BY person_id',
    )
    .all<{ personId: string }>();
  return results.map(({ personId }) => personId);
}

export function enrollStatement(
  db: D1Database,
  personId: string,
  { enrollmentId, criteriaVersion, reasonEntryId, started }: Omit<Enrollment, 'ended'>,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_enrollment (enrollment_id, person_id, criteria_version, reason_kind,
         reason_reference, started_at, start_entered_at, started_by, start_service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      enrollmentId,
      personId,
      criteriaVersion,
      DEVICE_ENTRY,
      reasonEntryId,
      started.effectiveAt,
      started.enteredAt,
      started.enteredBy,
      started.serviceUnitId,
    );
}

/** Ends an enrollment; the database refuses it whole when another request already did. */
export function endStatement(
  db: D1Database,
  enrollmentId: string,
  ended: EndedByHand,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE pm25_enrollment
          SET ended_at = ?, end_entered_at = ?, ended_by = ?, end_service_unit_id = ?,
              end_reason = ?
        WHERE enrollment_id = ?`,
    )
    .bind(
      ended.effectiveAt,
      ended.enteredAt,
      ended.enteredBy,
      ended.serviceUnitId,
      ended.reason,
      enrollmentId,
    );
}
