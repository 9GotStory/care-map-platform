import type { RecordedFact } from './fact-repository';
import type { Ending } from './history-repository';
import { latest } from './person-repository';

/**
 * The Supporting Care Units of a Person (#20; ADR-0007), as recorded. They are shown,
 * and no query that decides who reaches a Person reads them (ADR-0009).
 */

export interface SupportingUnitRow extends RecordedFact, Ending {
  entryId: string;
  serviceUnitId: string;
  name: string;
}

/** Every unit that supports or supported the Person, the one that began last first. */
export async function supportingUnits(
  db: D1Database,
  personId: string,
): Promise<SupportingUnitRow[]> {
  const { results } = await db
    .prepare(
      `SELECT s.entry_id AS entryId, s.service_unit_id AS serviceUnitId, u.name, s.effective_from AS effectiveFrom,
              s.recorded_at AS recordedAt, s.recorded_by AS recordedBy,
              e.effective_from AS endedFrom, e.recorded_at AS endRecordedAt,
              e.recorded_by AS endRecordedBy
         FROM registry_supporting_care_unit s
         JOIN registry_service_unit_version u
           ON u.service_unit_id = s.service_unit_id
          AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
         LEFT JOIN registry_supporting_care_unit_end e ON e.entry_id = s.entry_id
        WHERE s.person_id = ?
        ORDER BY s.effective_from DESC, s.recorded_at DESC, s.rowid DESC`,
    )
    .bind(personId)
    .all<SupportingUnitRow>();
  return results;
}
