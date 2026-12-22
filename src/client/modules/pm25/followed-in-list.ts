import type { FollowUpState } from '@shared/schemas/pm25-follow-up';
import { withPersonChanged } from '@/features/map/people-places';
import type { Counts, FollowUpList } from './follow-up-queries';

/**
 * A list as read, once this person on it stands as they do now: on their row, on the map and
 * in their unit's counts, so that none of them lags behind the stamp beside them. Someone with
 * no recorded address is counted apart, so only their row changes.
 */
export function withFollowUp(
  read: FollowUpList,
  handle: string,
  followUp: FollowUpList['people'][number]['followUp'],
): FollowUpList {
  const person = read.people.find((row) => row.handle === handle);
  if (!person) return read;
  const before: FollowUpState = person.followUp.state;
  const moved = (counts: Counts): Counts => {
    const left = { ...counts, [before]: counts[before] - 1 };
    return { ...left, [followUp.state]: left[followUp.state] + 1 };
  };
  const whose = person.responsibleUnit;
  const sameUnit = (unit: FollowUpList['progress'][number]['unit']) =>
    unit.kind === whose.kind &&
    (unit.kind !== 'unit' || (whose.kind === 'unit' && unit.serviceUnitId === whose.serviceUnitId));
  return {
    ...read,
    people: read.people.map((row) => (row === person ? { ...row, followUp } : row)),
    map: {
      ...read.map,
      places: withPersonChanged(read.map.places, person.personKey, { state: followUp.state }),
    },
    progress:
      person.residence === null
        ? read.progress
        : read.progress.map((row) =>
            sameUnit(row.unit) ? { ...row, inArea: moved(row.inArea) } : row,
          ),
  };
}
