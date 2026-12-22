import type { PersonOnMap } from './use-map-selection';

/** One Dwelling as a list's API places it, with everyone on the list who lives there. */
export interface PeoplePlace<Mapped extends PersonOnMap> {
  placeKey: string;
  latitude: number;
  longitude: number;
  people: Mapped[];
}

/** The places once this person stands otherwise, so that their pin never lags behind their row. */
export const withPersonChanged = <Mapped extends PersonOnMap>(
  places: readonly PeoplePlace<Mapped>[],
  personKey: string,
  change: Partial<Mapped>,
): PeoplePlace<Mapped>[] =>
  places.map((place) => ({
    ...place,
    people: place.people.map((person) =>
      person.personKey === personKey ? { ...person, ...change } : person,
    ),
  }));
