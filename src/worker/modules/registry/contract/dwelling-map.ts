import { positionOf, type DwellingLocation } from '@shared/schemas/person';
import type { Handles } from '../../../platform/handles/handles';

/** Where each Person's Dwelling is, by Person ID. */
export type LocationsByPerson = ReadonlyMap<string, DwellingLocation>;

/** Someone on a list, and where they live; null when no Primary Residence is recorded. */
interface ListedPerson {
  personId: string;
  dwelling: { dwellingId: string } | null;
}

/** Someone at a place on the map: by keys and what their list shows of them, never by name. */
type MappedPerson<Shown> = Shown & {
  /** The same key as their row on the list carries, all session long. */
  personKey: string;
  /** The page of the list they are on, so that choosing them on the map leads to their row. */
  page: number;
};

/** One Dwelling on the map, with everyone on the list who lives there. */
interface MapPlace<Shown> {
  /** Tells this Dwelling from the others; never its Dwelling ID (BEH-051). */
  placeKey: string;
  latitude: number;
  longitude: number;
  people: MappedPerson<Shown>[];
}

/**
 * The map beside a Module's list of people (#32, #46): one place for each Dwelling with
 * coordinates, for these members in the order of the list, whichever page they are on.
 */
export async function dwellingMapOf<Member extends ListedPerson, Shown extends object>(
  members: readonly Member[],
  {
    pageSize,
    handles,
    locations,
    shown,
  }: {
    /** How many of these members a page of the list holds, in this order. */
    pageSize: number;
    handles: Handles;
    locations: LocationsByPerson;
    /** What the map shows of one of them: no name and no ID. */
    shown: (member: Member) => Shown;
  },
) {
  const places = new Map<string, MapPlace<Shown>>();
  const unplaced: Member[] = [];
  const unplacedDwellings = new Set<string>();
  for (const [index, member] of members.entries()) {
    const { personId, dwelling } = member;
    const location = locations.get(personId);
    // Someone who left the reader's reach between two reads is on neither the list nor the map.
    if (!location || !dwelling) continue;
    const { dwellingId } = dwelling;
    const position = positionOf(location);
    if (!position) {
      unplaced.push(member);
      unplacedDwellings.add(dwellingId);
      continue;
    }
    const place = places.get(dwellingId) ?? {
      placeKey: await handles.mark('dwelling', dwellingId),
      latitude: position.latitude,
      longitude: position.longitude,
      people: [],
    };
    place.people.push({
      ...shown(member),
      personKey: await handles.mark('person', personId),
      page: Math.floor(index / pageSize) + 1,
    });
    places.set(dwellingId, place);
  }
  return {
    places: [...places.values()],
    /** Still on the list, though the map has nowhere to put them. */
    unplaced,
    unplacedDwellings: unplacedDwellings.size,
    /** How many Persons the map places, for the Audit Log: more than a page of the list names. */
    mappedCount: [...places.values()].reduce((count, { people }) => count + people.length, 0),
  };
}
