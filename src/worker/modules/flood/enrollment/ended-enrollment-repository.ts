import type { Statement } from '../../../platform/outbox/handler';

/**
 * Ends every Flood enrollment of this Person made by that moment, ordinary or an Emergency
 * Enrollment in any event, and keeps the rows. One made since is a decision of its own and
 * stays, and one already ended keeps the end it has, so the same news twice changes nothing.
 */
export const enrollmentsEnded = (
  personId: string,
  /** When, and by which command or event, for nobody ended it by hand. */
  { at, by }: { at: string; by: string },
): Statement => ({
  sql: `UPDATE flood_enrollment SET ended_at = ?, ended_by = ?
         WHERE person_id = ? AND ended_at IS NULL AND started_at <= ?`,
  binds: [at, by, personId, at],
});
