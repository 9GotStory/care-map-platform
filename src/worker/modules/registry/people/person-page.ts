import type { Context } from 'hono';
import type { PersonSection } from '@shared/schemas/person';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { authorize } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { addressView } from './address-view';
import { adlStateOf, mayMarkInError, membershipHistoryOf, type MembershipVersion } from './adl';
import { assessmentHistory, membershipVersions, type HistoryRow } from './adl-repository';
import { careNetworkMembers } from './care-network-repository';
import {
  careNetworkView,
  devicesView,
  numbersView,
  type CareNetworkView,
  type DevicesView,
} from './care-network-view';
import { contactNumbersFor } from './contact-number-repository';
import { deviceEntries } from './device-repository';
import { coResidentsOf } from './dwelling-repository';
import { endingOf } from './history';
import {
  correctedAddresses,
  earlierResidences,
  endedContactNumbers,
  noneFactVersions,
  primaryCaregiverVersions,
} from './history-repository';
import { ageOf, dateOfBirthFrom, thaiDateOf } from './person-age';
import {
  personDetails,
  responsibleUnitOf,
  type ListedPersonRow,
  type PersonDetailsRows,
  type PersonRow,
  type RecordedRow,
} from './person-repository';
import { lastConfirmed, sectionStates, type SectionRecords } from './section-states';
import { stampOf } from './stamp';
import { supportingUnits, type SupportingUnitRow } from './supporting-unit-repository';
import { mayRequestTransfer } from './transfer';
import { pendingTransferRequest, type TransferRequestRow } from './transfer-repository';

/**
 * The person page as the hub (#12, #20; information architecture §5): everything
 * the registry holds about one Person already found in scope, for one reader.
 */

/** The age a row's recorded facts give, as of now. */
export const ageFrom = (row: PersonRow | ListedPersonRow, now: number) =>
  ageOf(
    dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
    row.recordedAgeYears === null || row.recordedAgeAsOf === null
      ? null
      : { years: row.recordedAgeYears, asOf: row.recordedAgeAsOf },
    now,
  );

/** The units that support the Person now, and those that did with the days it lasted. */
function supportingUnitsView(rows: readonly SupportingUnitRow[], names: Map<string, string>) {
  const unit = (entry: SupportingUnitRow) => ({
    serviceUnitId: entry.serviceUnitId,
    name: entry.name,
    from: thaiDateOf(entry.effectiveFrom),
    recorded: stampOf(entry, names),
  });
  return {
    current: rows.filter((entry) => entry.endedFrom === null).map(unit),
    earlier: rows.flatMap((entry) => {
      const end = endingOf(entry);
      if (end === null) return [];
      return [
        {
          ...unit(entry),
          to: thaiDateOf(end.effectiveFrom),
          ended: stampOf(end, names),
        },
      ];
    }),
  };
}

/** Whether the Person is in the Unassigned queue: Active, not Deceased and with no unit (Spec #4 story 88). */
const waitsForUnit = (row: PersonRow) =>
  row.serviceUnitId === null &&
  row.registrationStatus === 'active' &&
  row.vitalStatus !== 'deceased';

/**
 * What about the Person waits for a decision by the District Health Office, the one
 * opened first first (#1 story 95): that they are Unassigned, each question about
 * the quality of their data, and a pending Transfer request.
 */
function openItemsOf(
  row: PersonRow,
  reviews: PersonDetailsRows['dwellingReviews'],
  transfer: TransferRequestRow | null,
  names: Map<string, string>,
) {
  const opened = (recorded: RecordedRow) => stampOf(recorded, names);
  return [
    ...(waitsForUnit(row)
      ? [
          {
            kind: 'unassigned' as const,
            opened: opened({ recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy }),
          },
        ]
      : []),
    ...reviews.map((item) => ({
      kind: 'data_quality_review' as const,
      itemType: item.itemType,
      opened: opened(item),
    })),
    ...(transfer === null
      ? []
      : [
          {
            kind: 'transfer_request' as const,
            requestingUnit: {
              serviceUnitId: transfer.requestingUnitId,
              name: transfer.requestingUnitName,
            },
            receivingUnit: {
              serviceUnitId: transfer.receivingUnitId,
              name: transfer.receivingUnitName,
            },
            reason: transfer.reason,
            opened: opened(transfer),
          },
        ]),
  ].sort((a, b) => a.opened.at.localeCompare(b.opened.at));
}

/** The mark that an ADL Assessment was recorded in error, as a record of its own. */
const errorRecordOf = (entry: HistoryRow): RecordedRow | null =>
  entry.errorRecordedAt === null || entry.errorRecordedBy === null
    ? null
    : { recordedAt: entry.errorRecordedAt, recordedBy: entry.errorRecordedBy };

/** The person page header (#1 story 92): who, how old, whose care, and both statuses apart. */
function personView(row: PersonRow, now: number) {
  return {
    fullName: row.fullName,
    sex: row.sex,
    age: ageFrom(row, now),
    // As recorded: a Recorded Age is never turned into a Date of Birth (GLOSSARY).
    dateOfBirth: dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
    recordedAge:
      row.recordedAgeYears === null ||
      row.recordedAgeAsOf === null ||
      row.recordedAgeSource === null
        ? null
        : {
            years: row.recordedAgeYears,
            asOf: row.recordedAgeAsOf,
            source: row.recordedAgeSource,
          },
    responsibleUnit: responsibleUnitOf(row),
    registrationStatus: row.registrationStatus,
    vitalStatus: row.vitalStatus,
  };
}

/**
 * The sections a person page asks to complete, in the order the spec names them
 * (Spec #1, Completeness). The national ID number is not recorded until #13.
 */
function toComplete(
  row: PersonRow,
  more: PersonDetailsRows,
  care: CareNetworkView,
  devices: DevicesView,
): PersonSection[] {
  return [
    row.birthDatePrecision === 'unknown' && 'date_of_birth',
    more.nationalId !== null && 'national_id',
    (more.dwelling === null || more.dwelling.locationState === 'none') && 'dwelling_location',
    care.caregiver.state === 'not_recorded' && 'caregiver',
    more.assessment === null && 'adl',
    devices.devices.state === 'not_recorded' && 'medical_device_dependency',
    row.serviceUnitId === null && 'responsible_unit',
  ].filter((section): section is PersonSection => section !== false);
}

/** The person page below its header: health, Dwelling, the national ID answer, what is left. */
function detailsView(
  row: PersonRow,
  more: PersonDetailsRows,
  names: Map<string, string>,
  dwellingHandle: string | null,
  adl: {
    history: readonly (HistoryRow & { handle: string; canMarkInError: boolean })[];
    memberships: readonly (MembershipVersion & RecordedRow)[];
  },
  care: CareNetworkView,
  devices: DevicesView,
  records: SectionRecords,
) {
  const stamp = (recorded: RecordedRow | null) => recorded && stampOf(recorded, names);
  const { dwelling } = more;
  const current = adlStateOf(more.assessment);
  const memberships = membershipHistoryOf(adl.memberships);
  return {
    // What each registry section says of itself: recorded, not recorded or unknown (#20).
    sections: sectionStates(row, more, current, memberships, care, devices, (section) =>
      stamp(lastConfirmed(records[section])),
    ),
    // Not Assessed, Assessment Unknown or a confirmed result: never one passed off as another.
    adl: current,
    // Bed-bound and Home-bound, as the Current Assessment began and ended them.
    memberships: {
      current: memberships.current.map(({ begunBy, ...membership }) => ({
        ...membership,
        recorded: stampOf(begunBy, names),
      })),
      earlier: memberships.earlier.map(({ endedBy, ...membership }) => ({
        ...membership,
        recorded: stampOf(endedBy, names),
      })),
    },
    // Every ADL Assessment, the one carried out last first: none is ever edited or removed.
    adlHistory: adl.history.map((entry) => {
      const result = adlStateOf(entry);
      return {
        // The assessment's own session-bound handle, to mark it recorded in error.
        handle: entry.handle,
        carriedOutOn: entry.carriedOutOn,
        totalScore: entry.totalScore,
        level: result.state === 'assessed' ? result.level : null,
        provisional: result.state === 'assessed' && result.provisional,
        current: entry.isCurrent === 1,
        assessor:
          entry.assessorKind === 'account'
            ? { kind: 'account' as const, name: names.get(entry.assessor) ?? null }
            : { kind: 'named' as const, name: entry.assessor },
        dataSource: entry.dataSource,
        recorded: stamp(entry),
        // Whether the reader may mark it recorded in error now, so the page offers it to them only.
        canMarkInError: entry.canMarkInError,
        inError:
          entry.errorReason === null ||
          entry.errorRecordedAt === null ||
          entry.errorRecordedBy === null
            ? null
            : {
                reason: entry.errorReason,
                recorded: stamp({
                  recordedAt: entry.errorRecordedAt,
                  recordedBy: entry.errorRecordedBy,
                }),
              },
      };
    }),
    dwelling:
      dwelling && dwellingHandle
        ? {
            // The Dwelling's own session-bound handle, for its correction (#17).
            handle: dwellingHandle,
            ...addressView(dwelling),
            // The day the Person began living here, in Thailand.
            residenceFrom: thaiDateOf(dwelling.residenceFrom),
            dataQualityReviews: more.dwellingReviews.map(({ itemType }) => itemType),
          }
        : null,
    nationalId: more.nationalId && {
      answer: 'reason' as const,
      reason: more.nationalId.noNumberReason,
    },
    // When each section was last recorded, and by whom (brief: every fact shows when it was last confirmed).
    recorded: {
      identity: stamp({ recordedAt: row.identityRecordedAt, recordedBy: row.identityRecordedBy }),
      nationalId: stamp(more.nationalId),
      dwelling: stamp(more.dwelling),
      health: stamp(more.assessment),
      responsibleUnit: stamp({ recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy }),
    },
    ...care,
    ...devices,
    toComplete: toComplete(row, more, care, devices),
    // Who was responsible from when, newest first: an assignment is kept, never overwritten.
    careHistory: more.careHistory.map((entry, index) => ({
      responsibleUnit: responsibleUnitOf(entry),
      from: entry.effectiveFrom,
      // Until the next one began; null for the one in effect.
      to: more.careHistory[index - 1]?.effectiveFrom ?? null,
      recordedBy: names.get(entry.recordedBy) ?? null,
      reason: entry.reason,
    })),
  };
}

/**
 * The person page of a Person found in the caller's scope, whose protected read is
 * already recorded (ADR-0029). Every person, Dwelling or fact it names carries a
 * session-bound handle, never an ID (BEH-051).
 */
export async function personPageOf(c: Context<AppEnv>, row: PersonRow) {
  const more = await personDetails(c.env.DB, row.personId);
  const adl = {
    history: await Promise.all(
      (await assessmentHistory(c.env.DB, row.personId)).map(async (entry) => ({
        ...entry,
        handle: await c.var.handles.issue('adl-assessment', entry.assessmentId),
        canMarkInError:
          entry.errorReason === null && mayMarkInError(entry, c.var.account, c.var.now()),
      })),
    ),
    memberships: await membershipVersions(c.env.DB, row.personId),
  };
  const members = await Promise.all(
    (await careNetworkMembers(c.env.DB, row.personId)).map(async (member) => ({
      ...member,
      handle: await c.var.handles.issue('care-network-member', member.memberId),
    })),
  );
  const devices = await Promise.all(
    (await deviceEntries(c.env.DB, row.personId)).map(async (entry) => ({
      ...entry,
      handle: await c.var.handles.issue('device-dependency', entry.entryId),
    })),
  );
  const noCaregiver = await noneFactVersions(c.env.DB, row.personId, 'caregiver');
  const primary = await primaryCaregiverVersions(c.env.DB, row.personId);
  const noDevice = await noneFactVersions(c.env.DB, row.personId, 'device');
  // Contact numbers only for a reader with Field-level Access to them (ADR-0009).
  const seesNumbers = authorize(c.var.account, {
    permissions: REGISTRY_PERMISSIONS,
    action: PERSON_ACTIONS.read,
    fields: ['contact'],
  }).allowed;
  const numberRows = seesNumbers
    ? await Promise.all(
        (await contactNumbersFor(c.env.DB, c.var.organizationScope, row.personId)).map(
          async (entry) => ({
            ...entry,
            handle: await c.var.handles.issue('contact-number', entry.numberId),
          }),
        ),
      )
    : null;
  const endedNumbers = seesNumbers ? await endedContactNumbers(c.env.DB, row.personId) : [];
  // A linked Caregiver's number is recorded on their own Person, so it confirms nothing here.
  const ownRecordNumbers = [
    ...(numberRows ?? []).filter((entry) => entry.personId === row.personId),
    ...endedNumbers,
    ...endedNumbers.map((entry) => ({
      recordedAt: entry.endRecordedAt,
      recordedBy: entry.endRecordedBy,
      memberId: entry.memberId,
    })),
  ];
  const residences = await earlierResidences(c.env.DB, row.personId);
  const corrections = await correctedAddresses(c.env.DB, row.personId);
  const supporting = await supportingUnits(c.env.DB, row.personId);
  const records: SectionRecords = {
    identity: [
      { recordedAt: row.identityRecordedAt, recordedBy: row.identityRecordedBy },
      more.nationalId,
      ...ownRecordNumbers.filter((entry) => entry.memberId === null),
    ],
    residence: [
      more.dwelling,
      more.dwelling && {
        recordedAt: more.dwelling.residenceRecordedAt,
        recordedBy: more.dwelling.residenceRecordedBy,
      },
    ],
    care_network: [
      ...members,
      ...members.map(endingOf),
      ...primary,
      ...noCaregiver,
      ...ownRecordNumbers.filter((entry) => entry.memberId !== null),
    ],
    health: [
      ...adl.history,
      ...adl.history.map(errorRecordOf),
      ...devices,
      ...devices.map(endingOf),
      ...noDevice,
    ],
    // A new Current Assessment confirms them, also when it changes none.
    memberships: [...adl.memberships, more.assessment],
    responsible_units: [
      { recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy },
      ...supporting,
      ...supporting.map(endingOf),
    ],
  };
  const transfer = await pendingTransferRequest(c.env.DB, row.personId);
  const names = await displayNamesOf(
    c.env.DB,
    [
      // Everyone who recorded anything shown, linked Caregivers' numbers included.
      ...Object.values(records).flatMap((of) => of.map((record) => record?.recordedBy)),
      ...(numberRows ?? []).map((entry) => entry.recordedBy),
      ...more.careHistory.map((entry) => entry.recordedBy),
      transfer?.recordedBy,
      ...more.dwellingReviews.map((item) => item.recordedBy),
      ...residences.map((entry) => entry.recordedBy),
      ...corrections.map((entry) => entry.recordedBy),
      ...adl.history.map((entry) => (entry.assessorKind === 'account' ? entry.assessor : null)),
    ].filter((userId): userId is string => typeof userId === 'string'),
  );
  const stamp = (recorded: RecordedRow) => stampOf(recorded, names);
  const dwellingHandle =
    more.dwelling && (await c.var.handles.issue('dwelling', more.dwelling.dwellingId));
  // Who else in reach lives here, to link as a Caregiver without retyping them (#16).
  const coResidents = more.dwelling
    ? await Promise.all(
        (
          await coResidentsOf(
            c.env.DB,
            c.var.organizationScope,
            more.dwelling.dwellingId,
            row.personId,
          )
        )
          // Nobody already caring for them is offered twice.
          .filter(
            (resident) =>
              !members.some(
                (member) =>
                  member.linkedPersonId === resident.personId && member.endedFrom === null,
              ),
          )
          .map(async (resident) => ({
            handle: await c.var.handles.issue('person', resident.personId),
            fullName: resident.fullName,
          })),
      )
    : [];
  return {
    ...personView(row, c.var.now()),
    openItems: openItemsOf(row, more.dwellingReviews, transfer, names),
    // Whether the page offers the Transfer request to this reader (#20); the server decides again.
    canRequestTransfer: mayRequestTransfer(c.var.account, row, transfer !== null),
    supportingUnits: supportingUnitsView(supporting, names),
    // Where the Person lived before, and what each Dwelling Correction replaced.
    residenceHistory: {
      earlier: residences.map((entry) => ({
        address: addressView(entry),
        from: thaiDateOf(entry.from),
        to: thaiDateOf(entry.to),
        recorded: stamp(entry),
      })),
      corrections: corrections.map((entry) => ({
        before: addressView(entry),
        recorded: stamp(entry),
      })),
    },
    // The numbers no longer in use, the Person's own or a member's, only for a reader who
    // may see numbers at all; each with the record that ended it.
    contactNumberHistory: seesNumbers
      ? endedNumbers.map((entry) => ({
          memberName: members.find((member) => member.memberId === entry.memberId)?.name ?? null,
          number: entry.number,
          from: thaiDateOf(entry.effectiveFrom),
          to: thaiDateOf(entry.endedFrom),
          recorded: stamp({ recordedAt: entry.endRecordedAt, recordedBy: entry.endRecordedBy }),
        }))
      : null,
    coResidents,
    ...detailsView(
      row,
      more,
      names,
      dwellingHandle,
      adl,
      careNetworkView(
        members,
        noCaregiver,
        primary,
        numbersView(row.personId, numberRows, names),
        names,
      ),
      devicesView(devices, noDevice, names),
      records,
    ),
  };
}
