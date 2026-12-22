import type { Handles } from '../../../platform/handles/handles';
import { dwellingMapOf, type LocationsByPerson } from '../../registry/public-contract';
import type { StandingMember } from './event-list';

/**
 * The map beside the list: every member the filters keep, whichever page they are on, in the
 * order of the list, by order number and status (Spec #2 stories 60 to 63 and 66).
 */
export async function mapOf(
  members: readonly StandingMember[],
  {
    orderNumbers,
    ...placing
  }: {
    pageSize: number;
    handles: Handles;
    locations: LocationsByPerson;
    orderNumbers: ReadonlyMap<string, number> | null;
  },
) {
  const orderNumberOf = ({ personId }: StandingMember) => orderNumbers?.get(personId) ?? null;
  const { places, unplaced, unplacedDwellings, mappedCount } = await dwellingMapOf(members, {
    ...placing,
    shown: (member) => ({ orderNumber: orderNumberOf(member), status: member.status }),
  });
  return {
    map: {
      places,
      /** Still on the list, though the map has nowhere to put them (story 63). */
      unplaced: {
        dwellings: unplacedDwellings,
        orderNumbers: unplaced
          .flatMap((member) => orderNumberOf(member) ?? [])
          .sort((a, b) => a - b),
      },
    },
    mappedCount,
  };
}
