import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import { unitKeyOf, type EventListPage, type StatusCounts } from './flood-queries';

/**
 * A list as read, once this person on it stands as they do now: on their row, in the counts
 * and in the overview, so that the figures never lag behind the stamp beside them. The row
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
  return {
    ...read,
    people: read.people.map((row) =>
      row === person ? { ...row, evacuationStatus: current } : row,
    ),
    statusCounts: moved(read.statusCounts),
    overview: overview && {
      units: overview.units.map((row) =>
        unitKeyOf(row.unit) === unitKeyOf(person.responsibleUnit)
          ? { ...row, statusCounts: moved(row.statusCounts) }
          : row,
      ),
      villages: overview.villages.map((row) =>
        row.village.code === person.village.code
          ? { ...row, statusCounts: moved(row.statusCounts) }
          : row,
      ),
    },
  };
}
