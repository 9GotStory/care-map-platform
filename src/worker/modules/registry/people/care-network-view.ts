import type { MemberRow } from './care-network-repository';
import type { ContactNumberRow } from './contact-number-repository';
import type { DeviceRow } from './device-repository';
import type { NoneFactRow } from './fact-repository';
import { factStateOf } from './fact-state';
import { thaiDateOf } from './person-age';

/**
 * The Care Network, Medical Device Dependency and contact numbers as the person
 * page shows them (#16): what is in effect, the "none" facts, and the history.
 */

/** When a fact was recorded and by whom, by display name. */
const stampOf = (fact: { recordedAt: string; recordedBy: string }, names: Map<string, string>) => ({
  at: fact.recordedAt,
  by: names.get(fact.recordedBy) ?? null,
});

/**
 * The contact numbers in use on a person page, each with its own handle to end it
 * (#1 story 109), or null throughout for a reader without Field-level Access to them.
 */
export interface NumbersShown {
  own:
    | {
        handle: string;
        number: string;
        from: string;
        recorded: { at: string; by: string | null };
      }[]
    | null;
  of: (member: MemberRow) => { handle: string; number: string; from: string }[] | null;
}

export function numbersView(
  personId: string,
  rows: readonly (ContactNumberRow & { handle: string })[] | null,
  names: Map<string, string>,
): NumbersShown {
  const shown = (row: ContactNumberRow & { handle: string }) => ({
    handle: row.handle,
    number: row.number,
    from: thaiDateOf(row.effectiveFrom),
    recorded: stampOf(row, names),
  });
  return {
    own: rows && rows.filter((r) => r.personId === personId && r.memberId === null).map(shown),
    of: (member) =>
      rows &&
      rows
        .filter((r) =>
          member.linkedPersonId === null
            ? r.memberId === member.memberId
            : r.memberId === null && r.personId === member.linkedPersonId,
        )
        .map(shown),
  };
}

/**
 * The Care Network as the person page shows it (#16): Caregiver Not Recorded, No
 * Caregiver or the Caregivers in effect, never one passed off as another (#1 story 107).
 */
export function careNetworkView(
  members: readonly (MemberRow & { handle: string })[],
  noCaregiver: NoneFactRow | null,
  primaryMemberId: string | null,
  numbers: NumbersShown,
  names: Map<string, string>,
) {
  const current = members.filter((member) => member.endedFrom === null);
  const caregivers = current.filter((member) => member.kind === 'caregiver');
  const state = factStateOf(caregivers.length, noCaregiver?.state ?? null);
  return {
    // The Person's own numbers (Person Identity), shown with their Care Network's.
    contactNumbers: numbers.own,
    caregiver:
      state === 'recorded'
        ? { state: 'recorded' as const }
        : state === 'none' && noCaregiver
          ? {
              state: 'no_caregiver' as const,
              since: thaiDateOf(noCaregiver.effectiveFrom),
              recorded: stampOf(noCaregiver, names),
            }
          : { state: 'not_recorded' as const },
    caregivers: caregivers.map((member) => ({
      handle: member.handle,
      name: member.name,
      linked: member.linkedPersonId !== null,
      role: member.role,
      primary: member.memberId === primaryMemberId,
      contactNumbers: numbers.of(member),
      from: thaiDateOf(member.effectiveFrom),
      recorded: stampOf(member, names),
    })),
    healthVolunteers: current
      .filter((member) => member.kind === 'health_volunteer')
      .map((member) => ({
        handle: member.handle,
        name: member.name,
        linked: false,
        from: thaiDateOf(member.effectiveFrom),
        contactNumbers: numbers.of(member),
        recorded: stampOf(member, names),
      })),
    // Who was in the Care Network before, and from when to when: kept, never removed.
    careNetworkHistory: members.flatMap((member) =>
      member.endedFrom === null
        ? []
        : [
            {
              kind: member.kind,
              name: member.name,
              ...(member.role !== null && { role: member.role }),
              from: thaiDateOf(member.effectiveFrom),
              to: thaiDateOf(member.endedFrom),
            },
          ],
    ),
  };
}
export type CareNetworkView = ReturnType<typeof careNetworkView>;

/**
 * Medical Device Dependency as the person page shows it (#1 story 108): not
 * recorded, No Device, or the devices in effect, never one passed off as another.
 */
export function devicesView(
  entries: readonly (DeviceRow & { handle: string })[],
  noDevice: NoneFactRow | null,
  names: Map<string, string>,
) {
  const current = entries.filter((entry) => entry.endedFrom === null);
  const state = factStateOf(current.length, noDevice?.state ?? null);
  return {
    devices:
      state === 'recorded'
        ? {
            state: 'recorded' as const,
            entries: current.map((entry) => ({
              handle: entry.handle,
              device: entry.device,
              from: thaiDateOf(entry.effectiveFrom),
              recorded: stampOf(entry, names),
            })),
          }
        : state === 'none' && noDevice
          ? {
              state: 'none' as const,
              since: thaiDateOf(noDevice.effectiveFrom),
              recorded: stampOf(noDevice, names),
            }
          : { state: 'not_recorded' as const },
    // What the Person relied on before, from when to when: kept, never removed.
    deviceHistory: entries.flatMap((entry) =>
      entry.endedFrom === null
        ? []
        : [
            {
              device: entry.device,
              from: thaiDateOf(entry.effectiveFrom),
              to: thaiDateOf(entry.endedFrom),
            },
          ],
    ),
  };
}
export type DevicesView = ReturnType<typeof devicesView>;
