import { FLOOD_SECTION_PATH } from '@shared/modules/flood';
import { homeRoleOf } from '@shared/schemas/access';
import type { OpenEvent, OpenEventSource } from '../../../platform/modules/open-events';
import { registryContractFrom } from '../../registry/public-contract';
import { listOpenFloodEvents } from '../events/event-repository';
import { FLOOD_ACTIONS } from '../permissions';
import { holdsAnyone, HOLDS_FIELDS, type ListedEvent } from './event-list';

/**
 * The open Flood Events for the strip: name and area only, never a Person (Spec #2, What
 * Flood offers others), and whether each holds people of the reader's unit.
 */
export async function openFloodEvents(source: OpenEventSource): Promise<OpenEvent[]> {
  return Promise.all(
    (await listOpenFloodEvents(source.db)).map(async (event) => ({
      key: event.eventId,
      name: event.name,
      area: event.areaDescription,
      state: 'open' as const,
      declaredAt: event.declaredAt,
      opens: { action: FLOOD_ACTIONS.viewEvents, path: FLOOD_SECTION_PATH },
      // The event stays in the strip whatever becomes of this (Spec #2 story 12).
      becomesHome: await holdsUnitsPeople(source, event).catch(() => 'unknown' as const),
    })),
  );
}

async function holdsUnitsPeople(
  { db, viewer, reachFor }: OpenEventSource,
  event: ListedEvent,
): Promise<boolean> {
  // Only a unit's people list gives way to an event, so nobody else's reach is read.
  if (homeRoleOf(viewer.roles) !== 'service_unit_staff') return false;
  const reach = reachFor(FLOOD_ACTIONS.viewList, HOLDS_FIELDS);
  if (!reach) return false;
  const registry = registryContractFrom(reach.contracts);
  return holdsAnyone({ db, registry, context: reach.context }, event);
}
