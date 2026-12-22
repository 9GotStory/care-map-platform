import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import { unitKeyOf, type EventListPage, type StatusCounts } from './flood-queries';

type OverviewUnit = NonNullable<EventListPage['overview']>['units'][number];

/**
 * A list as read, once this person on it stands as they do now: on their row, in the counts
 * on the map and in the overview, so that none of them lags behind the stamp beside them. The row
 * stays though a filter would now leave it out, until the list is read again.
 */
export function withStatus(
  read: EventListPage,
  handle: string,
  current: EvacuationStatusView,
): EventListPage {
  const person = read.people.find((row) => row.handle === handle);
  if (!person) return read;
  const before = person.evacuationStatus.status;
  const moved = (counts: StatusCounts): StatusCounts => {
    const left = { ...counts, [before]: counts[before] - 1 };
    return { ...left, [current.status]: left[current.status] + 1 };
  };
  const { overview } = read;
  // A stamp names its unit and no more, so a name two units share says nothing of either.
  const by = current.recorded?.organization;
  const savers =
    by?.kind === 'unit'
      ? overview?.units.filter(({ unit }) => unit.kind === 'unit' && unit.name === by.name)
      : undefined;
  const lastSaved = (row: OverviewUnit) => {
    const entered = current.recorded?.enteredAt;
    if (!entered || savers?.length !== 1 || savers[0] !== row) return row.lastSavedAt;
    return row.lastSavedAt !== null && row.lastSavedAt > entered ? row.lastSavedAt : entered;
  };
  return {
    ...read,
    people: read.people.map((row) =>
      row === person ? { ...row, evacuationStatus: current } : row,
    ),
    map: {
      ...read.map,
      places: read.map.places.map((place) => ({
        ...place,
        people: place.people.map((each) =>
          each.personKey === person.personKey ? { ...each, status: current.status } : each,
        ),
      })),
    },
    statusCounts: moved(read.statusCounts),
    overview: overview && {
      units: overview.units.map((row) => ({
        ...row,
        lastSavedAt: lastSaved(row),
        statusCounts:
          unitKeyOf(row.unit) === unitKeyOf(person.responsibleUnit)
            ? moved(row.statusCounts)
            : row.statusCounts,
      })),
      villages: overview.villages.map((row) =>
        row.village.code === person.village.code
          ? { ...row, statusCounts: moved(row.statusCounts) }
          : row,
      ),
    },
  };
}
