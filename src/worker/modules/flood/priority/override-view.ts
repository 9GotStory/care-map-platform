import type { PriorityOverrideView } from '@shared/schemas/evacuation-priority';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import type { ListReader } from '../../registry/public-contract';
import type { OverrideInForce } from './override-repository';

/** Each of these overrides as staff read it: its level, why, and who made it, by name as now (story 57). */
export async function overrideViewsOf(
  { db, registry, context }: ListReader,
  overrides: readonly OverrideInForce[],
): Promise<Map<string, PriorityOverrideView>> {
  if (overrides.length === 0) return new Map();
  const [names, units] = await Promise.all([
    displayNamesOf(
      db,
      overrides.map(({ enteredBy }) => enteredBy),
    ),
    registry.serviceUnitNames(context),
  ]);
  return new Map(
    overrides.map((override) => [
      override.personId,
      {
        level: override.level,
        reason: override.reason,
        // It takes effect as it is entered.
        recorded: recordedStampOf({ ...override, effectiveAt: override.enteredAt }, names, units),
      },
    ]),
  );
}
