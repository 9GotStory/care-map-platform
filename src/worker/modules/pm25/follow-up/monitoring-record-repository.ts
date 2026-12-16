import type { MonitoringRecord } from './follow-up-state';

/** Every Monitoring Record of an episode, whoever it is about: a caller keeps those of its own reach. */
export async function monitoringRecordsIn(
  db: D1Database,
  episodeId: string,
): Promise<MonitoringRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT m.person_id AS personId, m.channel, m.result, m.effective_at AS effectiveAt,
              m.entered_at AS enteredAt, m.entered_by AS enteredBy,
              m.service_unit_id AS serviceUnitId,
              r.record_id IS NOT NULL AND o.record_id IS NULL AS referralPending
         FROM pm25_monitoring_record m
         LEFT JOIN pm25_referral r ON r.record_id = m.record_id
         LEFT JOIN pm25_referral_outcome o ON o.record_id = r.record_id
        WHERE m.episode_id = ?`,
    )
    .bind(episodeId)
    .all<Omit<MonitoringRecord, 'referralPending'> & { referralPending: 0 | 1 }>();
  return results.map((row) => ({ ...row, referralPending: row.referralPending === 1 }));
}
