import type {
  NoNationalIdReason,
  PartState,
  RegistrySection,
  SectionPart,
} from '@shared/schemas/person';
import type { AdlState, MembershipHistory } from './adl';
import type { CareNetworkView, DevicesView } from './care-network-view';
import type { EndRecorded } from './history-repository';
import type { PersonDetailsRows, PersonRow, RecordedRow } from './person-repository';

/**
 * What each registry section of the person page says of itself (#20; #1 story 93):
 * which of its parts are recorded, not recorded or unknown, and who last confirmed it.
 */

export interface SectionState {
  parts: { part: SectionPart; state: PartState }[];
  /** The last thing recorded in it: when and by whom; null while nothing is. */
  confirmed: { at: string; by: string | null } | null;
}

const recordedIf = (recorded: boolean): PartState => (recorded ? 'recorded' : 'not_recorded');
const knownIf = (known: boolean): PartState => (known ? 'recorded' : 'unknown');

/** Having no number is an answer; not knowing it is unknown, and one still to enter is not recorded. */
const NATIONAL_ID_STATE: Record<NoNationalIdReason, PartState> = {
  no_card: 'recorded',
  not_thai_national: 'recorded',
  not_yet_known: 'unknown',
  number_pending_entry: 'not_recorded',
};

const ADL_PART_STATE: Record<AdlState['state'], PartState> = {
  assessed: 'recorded',
  unknown: 'unknown',
  not_assessed: 'not_recorded',
};

export function sectionStates(
  row: PersonRow,
  more: PersonDetailsRows,
  adl: AdlState,
  memberships: MembershipHistory,
  care: CareNetworkView,
  devices: DevicesView,
  confirmedIn: (section: RegistrySection) => SectionState['confirmed'],
): Record<RegistrySection, SectionState> {
  const { dwelling, nationalId } = more;
  const adlState = ADL_PART_STATE[adl.state];
  return {
    identity: {
      confirmed: confirmedIn('identity'),
      parts: [
        { part: 'name', state: 'recorded' },
        { part: 'sex', state: knownIf(row.sex !== 'unknown') },
        { part: 'date_of_birth', state: knownIf(row.birthDatePrecision !== 'unknown') },
        {
          part: 'national_id',
          state: nationalId ? NATIONAL_ID_STATE[nationalId.noNumberReason] : 'not_recorded',
        },
        // Left out for a reader without Field-level Access to them: nothing is said of them.
        ...(care.contactNumbers === null
          ? []
          : [
              {
                part: 'contact_numbers' as const,
                state: recordedIf(care.contactNumbers.length > 0),
              },
            ]),
      ],
    },
    residence: {
      confirmed: confirmedIn('residence'),
      parts: [
        { part: 'address', state: recordedIf(dwelling !== null) },
        {
          part: 'dwelling_location',
          state: recordedIf(dwelling !== null && dwelling.locationState !== 'none'),
        },
      ],
    },
    care_network: {
      confirmed: confirmedIn('care_network'),
      // No Caregiver is an established fact, so it is recorded (#1 story 107).
      parts: [{ part: 'caregiver', state: recordedIf(care.caregiver.state !== 'not_recorded') }],
    },
    health: {
      confirmed: confirmedIn('health'),
      parts: [
        { part: 'adl', state: adlState },
        {
          part: 'medical_device_dependency',
          state: recordedIf(devices.devices.state !== 'not_recorded'),
        },
      ],
    },
    memberships: {
      confirmed: confirmedIn('memberships'),
      // Memberships follow the Current Assessment: without one, "none" is not established.
      parts: [
        {
          part: 'memberships',
          state: memberships.current.length > 0 ? 'recorded' : adlState,
        },
      ],
    },
    responsible_units: {
      confirmed: confirmedIn('responsible_units'),
      // Unassigned is a recorded state of its own, never a gap (ADR-0007).
      parts: [{ part: 'responsible_unit', state: 'recorded' }],
    },
  };
}

/** Everything recorded in each section, ends included: the latest of them last confirmed it. */
export type SectionRecords = Record<RegistrySection, readonly (RecordedRow | null | undefined)[]>;

/** An ended fact's end as a record of its own; nothing while it is in effect. */
export const endRecordOf = (fact: EndRecorded): RecordedRow | null =>
  fact.endRecordedAt === null || fact.endRecordedBy === null
    ? null
    : { recordedAt: fact.endRecordedAt, recordedBy: fact.endRecordedBy };

/** The record made last, if any was. */
export function lastConfirmed(records: SectionRecords[RegistrySection]): RecordedRow | null {
  return records.reduce<RecordedRow | null>(
    (last, record) =>
      record && (last === null || record.recordedAt > last.recordedAt) ? record : last,
    null,
  );
}
