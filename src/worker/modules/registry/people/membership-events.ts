import type { Context } from 'hono';
import { MEMBERSHIP_ENDED, MEMBERSHIP_STARTED } from '@shared/modules/registry';
import type { AppEnv } from '../../../platform/http/app-env';
import type { MembershipChange } from './adl';

/** The events that say which memberships began and ended, one for each version written. */
export function membershipEvents(
  c: Context<AppEnv>,
  personId: string,
  changes: readonly Pick<MembershipChange, 'vulnerabilityGroup' | 'version' | 'state'>[],
): D1PreparedStatement[] {
  return changes.map((change) =>
    c.var.outbox.event({
      ...(change.state === 'member' ? MEMBERSHIP_STARTED : MEMBERSHIP_ENDED),
      aggregateId: personId,
      aggregateVersion: change.version,
      payload: { vulnerabilityGroup: change.vulnerabilityGroup },
    }),
  );
}
