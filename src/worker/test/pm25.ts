import type { FollowUpChannel, FollowUpResult } from '@shared/schemas/pm25-follow-up';

/** Closes the PM2.5 Episode that stands now. Test arrangement only: nothing closes one yet (#51). */
export async function closeEpisodes(db: D1Database): Promise<void> {
  await db.batch([
    // One only proposed is confirmed on the way, as no episode closes unconfirmed.
    db.prepare(
      `UPDATE pm25_episode SET status = 'confirmed', version = version + 1, name = 'test',
         decided_at = proposed_at, decided_by = 'test' WHERE status = 'proposed'`,
    ),
    db.prepare(
      `UPDATE pm25_episode SET status = 'closed', version = version + 1, closed_at = decided_at,
         closed_by = 'test' WHERE status = 'confirmed'`,
    ),
  ]);
}

/**
 * Closes the episode and ends every Individual Monitoring, so that a test starts with none.
 * Test arrangement only. Synthetic Data only (ADR-0018).
 */
export async function clearPm25(db: D1Database): Promise<void> {
  await closeEpisodes(db);
  await db
    .prepare(
      `UPDATE pm25_enrollment SET ended_at = start_entered_at, end_entered_at = start_entered_at,
         ended_by = 'test', end_reason = 'test' WHERE ended_at IS NULL`,
    )
    .run();
}

/**
 * Puts a Person under Individual Monitoring by their ID. Test arrangement only, for someone
 * whose handle no test holds. Synthetic Data only (ADR-0018).
 */
export async function recordMonitoring(db: D1Database, personId: string): Promise<void> {
  const at = '2026-12-14T00:00:00.000Z';
  await db
    .prepare(
      `INSERT INTO pm25_enrollment (enrollment_id, person_id, criteria_version, reason_kind,
         reason_reference, started_at, start_entered_at, started_by)
       VALUES (?, ?, 'enrollment-synthetic-1', 'medical_device_dependency', 'test', ?, ?, 'test')`,
    )
    .bind(crypto.randomUUID(), personId, at, at)
    .run();
}

/**
 * Records a follow-up of a Person within an episode, with a referral and its outcome where the
 * test needs them, for a test about something else. Test arrangement only: the command that
 * records one is tested on its own (#47). Synthetic Data only.
 */
export async function recordFollowUp(
  db: D1Database,
  followUp: {
    episodeId: string;
    personId: string;
    result: FollowUpResult;
    effectiveAt: string;
    enteredAt?: string;
    channel?: FollowUpChannel;
    enteredBy?: string;
    serviceUnitId?: string | null;
    referral?: 'pending' | 'settled';
  },
): Promise<void> {
  const {
    episodeId,
    personId,
    result,
    effectiveAt,
    enteredAt = effectiveAt,
    channel = 'phone',
    enteredBy = 'test',
    serviceUnitId = null,
    referral,
  } = followUp;
  const recordId = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO pm25_monitoring_record (record_id, episode_id, person_id, channel, result,
           effective_at, entered_at, entered_by, service_unit_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        recordId,
        episodeId,
        personId,
        channel,
        result,
        effectiveAt,
        enteredAt,
        enteredBy,
        serviceUnitId,
      ),
    ...(referral === undefined
      ? []
      : [
          db
            .prepare('INSERT INTO pm25_referral (record_id, destination_other) VALUES (?, ?)')
            .bind(recordId, 'ที่หมายสมมติ'),
        ]),
    ...(referral === 'settled'
      ? [
          db
            .prepare(
              `INSERT INTO pm25_referral_outcome (record_id, effective_at, entered_at, entered_by)
               VALUES (?, ?, ?, 'test')`,
            )
            .bind(recordId, enteredAt, enteredAt),
        ]
      : []),
  ]);
}
