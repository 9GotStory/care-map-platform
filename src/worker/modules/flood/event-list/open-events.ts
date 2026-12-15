import { FLOOD_SECTION_PATH } from '@shared/modules/flood';
import { homeRoleOf } from '@shared/schemas/access';
import type { OpenEvent, OpenEventSource } from '../../../platform/modules/open-events';
import { registryContractFrom } from '../../registry/public-contract';
import { findFloodEvent, listFloodEvents } from '../events/event-repository';
import { FLOOD_ACTIONS } from '../permissions';
import { holdsAnyone, HOLDS_FIELDS } from './event-list';

/**
 * The open Flood Events for the strip: name and area only, never a Person (Spec #2, What
 * Flood offers others), and whether each holds people of the reader's unit.
 */
export async function openFloodEvents(source: OpenEventSource): Promise<OpenEvent[]> {
  const open = (await listFloodEvents(source.db)).filter(({ closedAt }) => closedAt === null);
  return Promise.all(
    open.map(async ({ eventId, name, areaDescription, declaredAt }) => ({
      key: eventId,
      name,
      area: areaDescription,
      state: 'open' as const,
      declaredAt,
      opens: { action: FLOOD_ACTIONS.viewEvents, path: FLOOD_SECTION_PATH },
      becomesHome: await holdsUnitsPeople(source, eventId),
    })),
  );
}

async function holdsUnitsPeople(
  { db, viewer, reachFor }: OpenEventSource,
  eventId: string,
): Promise<boolean> {
  // Only a unit's people list gives way to an event, so nobody else's reach is read.
  if (homeRoleOf(viewer.roles) !== 'service_unit_staff') return false;
  const reach = reachFor(FLOOD_ACTIONS.viewList, HOLDS_FIELDS);
  const event = await findFloodEvent(db, eventId);
  if (!reach || !event) return false;
  const registry = registryContractFrom(reach.contracts);
  return holdsAnyone({ db, registry, context: reach.context }, event);
}
