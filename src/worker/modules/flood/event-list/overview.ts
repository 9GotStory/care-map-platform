import {
  byUnitName,
  unitKeyOf,
  type ListReader,
  type PrimaryResponsibleUnit,
} from '../../registry/public-contract';
import { lastSavedByUnit } from '../evacuation-status/status-repository';
import { ofUnit, statusCountsOf, type StatusCounts } from './counts';
import type { EventMembers, ListedEvent } from './event-list';

/** How far one unit has come with its people, or the district with those Unassigned. */
export interface UnitOverview {
  unit: PrimaryResponsibleUnit;
  statusCounts: StatusCounts;
  /** When the unit itself last entered a status in the event; null when it has not. */
  lastSavedAt: string | null;
}

export interface VillageOverview {
  village: { code: string; villageNumber: number; name: string };
  subdistrictName: string;
  statusCounts: StatusCounts;
}

/**
 * The event by unit and by village (Spec #2 story 37), for the district to compare: the whole
 * area, whatever is asked of the list. A unit with people there, or a village, stands in it
 * though nobody there is listed, so that it is seen to have nobody and not passed over.
 */
export async function overviewOf(
  { db, registry, context }: ListReader,
  { eventId, villageCodes }: ListedEvent,
  everyone: EventMembers,
): Promise<{ units: UnitOverview[]; villages: VillageOverview[] }> {
  const [lastSaved, subdistricts] = await Promise.all([
    lastSavedByUnit(db, eventId),
    registry.subdistricts(context),
  ]);
  const units = new Map(
    everyone.homes.map(({ responsibleUnit }) => [unitKeyOf(responsibleUnit), responsibleUnit]),
  );
  const villages = subdistricts.flatMap(({ name, villages }) =>
    villages.map((village) => ({ village, subdistrictName: name })),
  );
  return {
    // Each unit by name, then those Unassigned.
    units: [...units]
      .map(([key, unit]) => ({
        unit,
        statusCounts: statusCountsOf(ofUnit(everyone, key).members),
        lastSavedAt: lastSaved.get(key) ?? null,
      }))
      .sort((a, b) => byUnitName(a.unit, b.unit)),
    // In the order of the list.
    villages: villages
      .filter(({ village }) => villageCodes.includes(village.code))
      .sort((a, b) => a.village.code.localeCompare(b.village.code))
      .map(({ village: { code, villageNumber, name }, subdistrictName }) => ({
        village: { code, villageNumber, name },
        subdistrictName,
        statusCounts: statusCountsOf(
          everyone.members.filter(({ dwelling }) => dwelling.villageCode === code),
        ),
      })),
  };
}
