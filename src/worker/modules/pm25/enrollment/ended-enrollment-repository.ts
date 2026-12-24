import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { RegistryEnding } from '@shared/schemas/pm25-monitoring';
import type { Statement } from '../../../platform/outbox/handler';

/** Who an enrollment the registry ended was ended by, where one ended by hand names an account. */
export const ENDED_BY_REGISTRY = REGISTRY_MODULE.moduleId;

/**
 * Ends the Individual Monitoring of this Person that was entered by that moment, for what the
 * registry then said of them, and keeps the row. One entered since is a decision of its own and
 * stays, and one already ended keeps the end it has, so the same news twice changes nothing.
 */
export const enrollmentEnded = (
  personId: string,
  { at, because }: { at: string; because: RegistryEnding },
): Statement => ({
  sql: `UPDATE pm25_enrollment SET ended_at = ?, end_entered_at = ?, ended_by = ?, end_reason = ?
         WHERE person_id = ? AND ended_at IS NULL AND start_entered_at <= ?`,
  binds: [at, at, ENDED_BY_REGISTRY, because, personId, at],
});
