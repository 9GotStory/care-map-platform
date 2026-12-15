import type { RegistrySection } from '@shared/schemas/person';
import type { MembershipVersion } from './adl';
import type { HistoryRow } from './adl-repository';
import type { MemberRow } from './care-network-repository';
import type { DeviceRow } from './device-repository';
import type { NoneFactRow } from './fact-repository';
import { endingOf } from './history';
import type { EndedNumberRow, PrimaryCaregiverRow } from './history-repository';
import type { PersonDetailsRows, PersonRow, RecordedRow } from './person-repository';
import type { SupportingUnitRow } from './supporting-unit-repository';

/**
 * What was recorded in each registry section of one Person, so that the page can say
 * when and by whom each was last confirmed (#20; #1 story 93).
 */

/** Everything recorded in each section, ends included: the latest of them last confirmed it. */
export type SectionRecords = Record<RegistrySection, readonly (RecordedRow | null | undefined)[]>;

/** The record made last, if any was. */
export function lastConfirmed(records: SectionRecords[RegistrySection]): RecordedRow | null {
  return records.reduce<RecordedRow | null>(
    (last, record) =>
      record && (last === null || record.recordedAt > last.recordedAt) ? record : last,
    null,
  );
}

/** The rows of one Person that the sections are confirmed by. */
export interface PersonRecords {
  row: PersonRow;
  more: PersonDetailsRows;
  assessments: readonly HistoryRow[];
  memberships: readonly (MembershipVersion & RecordedRow)[];
  members: readonly MemberRow[];
  primary: readonly PrimaryCaregiverRow[];
  noCaregiver: readonly NoneFactRow[];
  devices: readonly DeviceRow[];
  noDevice: readonly NoneFactRow[];
  /** Numbers on the Person's own record: their own, with no member, or a member's. */
  numbers: readonly (RecordedRow & { memberId: string | null })[];
  endedNumbers: readonly EndedNumberRow[];
  supporting: readonly SupportingUnitRow[];
}

export function recordsBySection(of: PersonRecords): SectionRecords {
  const { row, more } = of;
  const numberRecords = [
    ...of.numbers,
    ...of.endedNumbers,
    ...of.endedNumbers.map((entry) => ({
      recordedAt: entry.endRecordedAt,
      recordedBy: entry.endRecordedBy,
      memberId: entry.memberId,
    })),
  ];
  return {
    identity: [
      { recordedAt: row.identityRecordedAt, recordedBy: row.identityRecordedBy },
      more.nationalId,
      ...numberRecords.filter((entry) => entry.memberId === null),
    ],
    residence: [
      more.dwelling,
      more.dwelling && {
        recordedAt: more.dwelling.residenceRecordedAt,
        recordedBy: more.dwelling.residenceRecordedBy,
      },
    ],
    care_network: [
      ...of.members,
      ...of.members.map(endingOf),
      ...of.primary,
      ...of.noCaregiver,
      ...numberRecords.filter((entry) => entry.memberId !== null),
    ],
    health: [
      ...of.assessments,
      ...of.assessments.map(errorRecordOf),
      ...of.devices,
      ...of.devices.map(endingOf),
      ...of.noDevice,
    ],
    // A new Current Assessment confirms them, also when it changes none.
    memberships: [...of.memberships, more.assessment],
    responsible_units: [
      { recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy },
      ...of.supporting,
      ...of.supporting.map(endingOf),
    ],
  };
}

/** The mark that an ADL Assessment was recorded in error, as a record of its own. */
const errorRecordOf = (entry: HistoryRow): RecordedRow | null =>
  entry.errorRecordedAt === null || entry.errorRecordedBy === null
    ? null
    : { recordedAt: entry.errorRecordedAt, recordedBy: entry.errorRecordedBy };
