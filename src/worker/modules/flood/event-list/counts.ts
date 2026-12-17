import { EVACUATION_STATUSES, type EvacuationStatus } from '@shared/schemas/evacuation-status';
import {
  byUnitName,
  unitKeyOf,
  type PrimaryResponsibleUnit,
  type SubdistrictArea,
} from '../../registry/public-contract';
import type { EventMembers, StandingMember } from './event-list';

/** How many people are in each Evacuation Status: not yet contacted is never folded into another (Spec #2 story 34). */
export type StatusCounts = Record<EvacuationStatus, number>;

export function statusCountsOf(members: readonly StandingMember[]): StatusCounts {
  const counts = Object.fromEntries(
    EVACUATION_STATUSES.map((status) => [status, 0]),
  ) as StatusCounts;
  for (const { status } of members) counts[status] += 1;
  return counts;
}

/** Those of one unit, or of nobody; everyone when no unit is chosen. */
export function ofUnit({ members, homes }: EventMembers, unit: string | undefined): EventMembers {
  const chosen = ({ responsibleUnit }: { responsibleUnit: PrimaryResponsibleUnit }) =>
    unit === undefined || unitKeyOf(responsibleUnit) === unit;
  return { members: members.filter(chosen), homes: homes.filter(chosen) };
}

/**
 * What is not known, counted apart from the statuses (Spec #2 story 35). No Flood Exposure
 * Assessment can be recorded yet (#39), so no Dwelling is assessed.
 */
export const gapsOf = ({ members, homes }: EventMembers) => ({
  peopleNotAssessed: members.length,
  dwellingsNotAssessed: new Set(homes.map(({ dwellingId }) => dwellingId)).size,
});

export const unassignedIn = ({ members }: EventMembers): number =>
  members.filter(({ responsibleUnit }) => responsibleUnit.kind === 'unassigned').length;

/** How far one unit has come with its people, or the district with those Unassigned. */
export interface UnitOverview {
  unit: PrimaryResponsibleUnit;
  statusCounts: StatusCounts;
  /** When the unit itself last entered a status in the event; null when it has not. */
  lastSavedAt: string | null;
}

/** The event by unit (Spec #2 story 37): the units with anyone listed by name, then those Unassigned. */
export function unitOverviewOf(
  members: readonly StandingMember[],
  lastSaved: ReadonlyMap<string, string>,
): UnitOverview[] {
  const units = new Map(
    members.map(({ responsibleUnit }) => [unitKeyOf(responsibleUnit), responsibleUnit]),
  );
  return [...units]
    .map(([key, unit]) => ({
      unit,
      statusCounts: statusCountsOf(
        members.filter(({ responsibleUnit }) => unitKeyOf(responsibleUnit) === key),
      ),
      lastSavedAt: lastSaved.get(key) ?? null,
    }))
    .sort((a, b) => byUnitName(a.unit, b.unit));
}

export interface VillageOverview {
  village: { code: string; villageNumber: number; name: string };
  subdistrictName: string;
  statusCounts: StatusCounts;
}

/**
 * The event by village (Spec #2 story 37), in the order of the list. Every village of the
 * area is there, so that one with nobody listed is seen to have nobody, not passed over.
 */
export function villageOverviewOf(
  members: readonly StandingMember[],
  villageCodes: readonly string[],
  subdistricts: readonly SubdistrictArea[],
): VillageOverview[] {
  return subdistricts
    .flatMap(({ name: subdistrictName, villages }) =>
      villages
        .filter(({ code }) => villageCodes.includes(code))
        .map(({ code, villageNumber, name }) => ({
          village: { code, villageNumber, name },
          subdistrictName,
          statusCounts: statusCountsOf(
            members.filter(({ dwelling }) => dwelling.villageCode === code),
          ),
        })),
    )
    .sort((a, b) => a.village.code.localeCompare(b.village.code));
}
