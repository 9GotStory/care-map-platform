import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import type { EventListQuery } from '@shared/schemas/flood-event';
import { unitKeyOf, type PrimaryResponsibleUnit } from '../../registry/public-contract';
import type { EventMembers, StandingMember } from './event-list';

/** How many people are in each Evacuation Status: not yet contacted is never folded into another (Spec #2 story 34). */
export type StatusCounts = Record<EvacuationStatus, number>;

export function statusCountsOf(members: readonly StandingMember[]): StatusCounts {
  const counts: StatusCounts = {
    not_contacted: 0,
    awaiting: 0,
    evacuated: 0,
    staying_in_place: 0,
    unreachable: 0,
  };
  for (const { status } of members) counts[status] += 1;
  return counts;
}

/** Those of one unit, or of nobody; everyone when no unit is chosen. */
export function ofUnit(
  { members, homes }: EventMembers,
  unit: EventListQuery['unit'],
): EventMembers {
  const chosen = ({ responsibleUnit }: { responsibleUnit: PrimaryResponsibleUnit }) =>
    unit === undefined || unitKeyOf(responsibleUnit) === unit;
  return { members: members.filter(chosen), homes: homes.filter(chosen) };
}

/** Those the list is kept to; `devicesNotRecorded` is how many asking for devices leaves out unasked. */
export function keptTo(
  members: readonly StandingMember[],
  { village, status, device }: EventListQuery,
) {
  const asked = members.filter(
    (member) =>
      (village === undefined || member.dwelling.villageCode === village) &&
      (status === undefined || member.status === status),
  );
  return {
    members: asked.filter(({ devices }) => device === undefined || devices === 'recorded'),
    devicesNotRecorded: asked.filter(({ devices }) => devices === 'not_recorded').length,
  };
}

/**
 * What is not known, counted apart from the statuses (Spec #2 story 35). No Flood Exposure
 * Assessment can be recorded yet (#39), so no Dwelling is assessed.
 */
export const notAssessedIn = ({ members, homes }: EventMembers) => ({
  peopleNotAssessed: members.length,
  dwellingsNotAssessed: new Set(homes.map(({ dwellingId }) => dwellingId)).size,
});

const countUnassigned = (people: readonly { responsibleUnit: PrimaryResponsibleUnit }[]) =>
  people.filter(({ responsibleUnit }) => responsibleUnit.kind === 'unassigned').length;

/**
 * The Unassigned people on the list, and those in the area who are not on it, so that nobody
 * falls between units (Spec #2 story 38). No figure where the reader sees none of them
 * anyway: in a unit's own list, or with one unit chosen, nought would only mislead.
 */
export function unassignedIn(
  { members, homes }: EventMembers,
  { ofDistrict, unit }: { ofDistrict: boolean; unit: EventListQuery['unit'] },
) {
  const oneUnitOnly = unit !== undefined && unit !== 'unassigned';
  if (!ofDistrict || oneUnitOnly) return { unassigned: null, unassignedNotListed: null };
  const unassigned = countUnassigned(members);
  return { unassigned, unassignedNotListed: countUnassigned(homes) - unassigned };
}
