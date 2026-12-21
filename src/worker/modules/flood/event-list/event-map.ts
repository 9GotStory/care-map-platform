import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import { positionOf } from '@shared/schemas/person';
import type { Handles } from '../../../platform/handles/handles';
import {
  batchesOf,
  type ListReader,
  type PersonDwellingLocation,
} from '../../registry/public-contract';
import type { StandingMember } from './event-list';

/** Where each of these members' Dwellings is, read a batch at a time. */
export async function locationsOf(
  { registry, context }: ListReader,
  members: readonly StandingMember[],
): Promise<ReadonlyMap<string, PersonDwellingLocation['location']>> {
  const locations = new Map<string, PersonDwellingLocation['location']>();
  for (const personIds of batchesOf(members.map(({ personId }) => personId))) {
    for (const row of await registry.dwellingLocations(context, { personIds })) {
      locations.set(row.personId, row.location);
    }
  }
  return locations;
}

/** Someone at a place on the map: by their order number and status, never by name (story 66). */
interface MappedPerson {
  /** The same key as their row on the list carries, all session long. */
  person: string;
  orderNumber: number | null;
  status: EvacuationStatus;
  /** The page of the list they are on, so that choosing them on the map leads to their row. */
  page: number;
}

/** One Dwelling on the map, with everyone on the list who lives there (story 62). */
interface MapPlace {
  /** Tells this Dwelling from the others; never its Dwelling ID (BEH-051). */
  place: string;
  latitude: number;
  longitude: number;
  people: MappedPerson[];
}

/**
 * The map beside the list: every member the filters keep, whichever page they are on, in the
 * order of the list (stories 60 to 63).
 */
export async function mapOf(
  members: readonly StandingMember[],
  {
    pageSize,
    handles,
    locations,
    orderNumbers,
  }: {
    /** How many of these members a page of the list holds, in this order. */
    pageSize: number;
    handles: Handles;
    locations: ReadonlyMap<string, PersonDwellingLocation['location']>;
    orderNumbers: ReadonlyMap<string, number> | null;
  },
) {
  const places = new Map<string, MapPlace>();
  const unplaced = new Set<string>();
  const unplacedOrderNumbers: number[] = [];
  for (const [index, { personId, dwelling, status }] of members.entries()) {
    const location = locations.get(personId);
    // Someone who left the reader's reach between two reads is on neither the list nor the map.
    if (!location) continue;
    const orderNumber = orderNumbers?.get(personId) ?? null;
    const position = positionOf(location);
    if (!position) {
      unplaced.add(dwelling.dwellingId);
      if (orderNumber !== null) unplacedOrderNumbers.push(orderNumber);
      continue;
    }
    const { latitude, longitude } = position;
    const { dwellingId } = dwelling;
    const place = places.get(dwellingId) ?? {
      place: await handles.mark('dwelling', dwellingId),
      latitude,
      longitude,
      people: [],
    };
    place.people.push({
      person: await handles.mark('person', personId),
      orderNumber,
      status,
      page: Math.floor(index / pageSize) + 1,
    });
    places.set(dwellingId, place);
  }
  return {
    places: [...places.values()],
    /** Still on the list, though the map has nowhere to put them (story 63). */
    unplaced: {
      dwellings: unplaced.size,
      orderNumbers: unplacedOrderNumbers.sort((a, b) => a - b),
    },
  };
}
