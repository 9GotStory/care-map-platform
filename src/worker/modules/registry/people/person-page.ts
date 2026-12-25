import type { Context } from 'hono';
import { itemTypeKey } from '@shared/schemas/data-quality';
import type { PersonSection } from '@shared/schemas/person';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { authorize } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import { lifecycleProgress } from '../../../platform/lifecycle/progress';
import { thaiDateOf } from '../../../platform/thai-calendar';
import { findPeople, foundPersonView } from '../duplicates/found-person';
import {
  DEATH_CORRECTION_ACTIONS,
  PERSON_ACTIONS,
  QUEUE_ACTIONS,
  REGISTRY_PERMISSIONS,
} from '../permissions';
import {
  openItemsAbout,
  openPossibleDuplicates,
  type OpenItemRow,
  type PossibleDuplicateRow,
} from '../work-items/open-items';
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
import { sectionsToComplete } from './completeness';
import { contactNumbersFor } from './contact-number-repository';
import { correctedDeath, endedByDeath } from './death-correction-repository';
import { checklistView } from './death-correction-view';
import { deviceEntries } from './device-repository';
import { coResidentsOf } from './dwelling-repository';
import { factsInEffect } from './facts-in-effect';
import { endingOf } from './history';
import {
  correctedAddresses,
  earlierResidences,
  endedContactNumbers,
  noneFactVersions,
  primaryCaregiverVersions,
} from './history-repository';
import { movedOutChecklist } from './moved-out-view';
import { ageFrom, dateOfBirthFrom } from './person-age';
import {
  namePartsFrom,
  personDetails,
  responsibleUnitOf,
  type PersonDetailsRows,
  type PersonRow,
  type RecordedRow,
} from './person-repository';
import { registrationStatusVersions, statusOperationOf } from './registration-status-repository';
import { lastConfirmed, recordsBySection, type SectionRecords } from './section-records';
import { sectionStates } from './section-states';
import { stampOf } from './stamp';
import { statusChangesOffered } from './status-changes-offered';
import { supportingUnits, type SupportingUnitRow } from './supporting-unit-repository';
import { temporaryReasonsOf } from './temporary-reason-repository';
import { mayRequestTransfer, mayTransfer, mayWithdrawTransfer } from './transfer';
import { vitalStatusVersions, type VitalStatusVersion } from './vital-status-repository';
import { pendingTransferRequest, type TransferRequestRow } from './transfer-repository';

/**
 * The person page as the hub (#12, #20; information architecture §5): everything
 * the registry holds about one Person already found in scope, for one reader.
 */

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

/** Who in scope the Person may be the same individual as, each opened by its own handle. */
type PossibleDuplicateView = Omit<PossibleDuplicateRow, 'mayBe'> & {
  mayBe: (Awaited<ReturnType<typeof foundPersonView>> & {
    /** The pair's own handle, for a reader who works the queue; null for anyone else (#60). */
    review: string | null;
  })[];
  /** Whether another they may be is outside the reader's scope: nothing more is said of them. */
  outOfReach: boolean;
};

/** Whether the Person is in the Unassigned queue: Active, not Deceased and with no unit (Spec #4 story 88). */
const waitsForUnit = (row: PersonRow) =>
  row.serviceUnitId === null &&
  row.registrationStatus === 'active' &&
  row.vitalStatus !== 'deceased';

/**
 * What about the Person waits for a decision by the District Health Office, the one
 * opened first first (#1 story 95): that they are Unassigned, each question about
 * the quality of their data, that they may be someone already registered, and a pending Transfer request.
 */
function openItemsOf(
  row: PersonRow,
  reviews: readonly (OpenItemRow & { handle: string | null })[],
  duplicate: PossibleDuplicateView | null,
  transfer: (TransferRequestRow & { handle: string | null; withdrawal: string | null }) | null,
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
      ownerModuleId: item.ownerModuleId,
      itemType: item.itemType,
      subjectKind: item.subjectKind,
      origin: item.origin,
      opened: opened({ recordedAt: item.openedAt, recordedBy: item.openedBy }),
      // The item's own handle, for a reader who works the queue; null for anyone else (#55).
      handle: item.handle,
    })),
    ...(duplicate === null
      ? []
      : [
          {
            kind: 'possible_duplicate' as const,
            opened: opened({ recordedAt: duplicate.openedAt, recordedBy: duplicate.openedBy }),
            // Only those in the reader's scope; another unit's Person is not mentioned (#14).
            mayBe: duplicate.mayBe,
            outOfReach: duplicate.outOfReach,
          },
        ]),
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
            // The request's own handle, for a reader who works the queue; null for anyone else (#59).
            handle: transfer.handle,
            // The same request's, for the unit that asked, to withdraw it; null for anyone else.
            withdrawal: transfer.withdrawal,
          },
        ]),
  ].sort((a, b) => a.opened.at.localeCompare(b.opened.at));
}

/** The person page header (#1 story 92): who, how old, whose care, and both statuses apart. */
function personView(row: PersonRow, now: number) {
  return {
    fullName: row.fullName,
    nameParts: namePartsFrom(row),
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
  reviews: readonly OpenItemRow[],
  toComplete: readonly PersonSection[],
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
            dataQualityReviews: reviews
              .filter(({ subjectKind }) => subjectKind === 'dwelling')
              .map(itemTypeKey),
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
      // Living there is its own record: a Dwelling Correction since changes the address only.
      residence:
        dwelling &&
        stamp({
          recordedAt: dwelling.residenceRecordedAt,
          recordedBy: dwelling.residenceRecordedBy,
        }),
      health: stamp(more.assessment),
      responsibleUnit: stamp({ recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy }),
    },
    ...care,
    ...devices,
    toComplete,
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

/** The checklist of the death corrected last, with what it ended; null when none was corrected. */
async function deathCorrectionView(
  c: Context<AppEnv>,
  personId: string,
  versions: readonly VitalStatusVersion[],
) {
  const corrected = correctedDeath(versions);
  return (
    corrected && {
      checklist: checklistView(await endedByDeath(c.env.DB, personId, corrected.death)),
    }
  );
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
          entry.errorReason === null &&
          // A record Registered in Error is left as it is until that is reversed (#22).
          row.registrationStatus !== 'registered_in_error' &&
          mayMarkInError(entry, c.var.account, c.var.now()),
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
  const residences = await earlierResidences(c.env.DB, row.personId);
  const corrections = await correctedAddresses(c.env.DB, row.personId);
  const supporting = await supportingUnits(c.env.DB, row.personId);
  const records = recordsBySection({
    row,
    more,
    assessments: adl.history,
    memberships: adl.memberships,
    members,
    primary,
    noCaregiver,
    devices,
    noDevice,
    // A linked Caregiver's number is recorded on their own Person, so it confirms nothing here.
    numbers: (numberRows ?? []).filter((entry) => entry.personId === row.personId),
    endedNumbers,
    supporting,
  });
  const worksTheQueue = authorize(c.var.account, {
    permissions: REGISTRY_PERMISSIONS,
    action: QUEUE_ACTIONS.read,
  }).allowed;
  const openReviews =
    (await openItemsAbout(c.env.DB, c.var.organizationScope, [row.personId])).get(row.personId) ??
    [];
  const reviews = await Promise.all(
    openReviews.map(async (item) => ({
      ...item,
      handle: worksTheQueue ? await c.var.handles.issue('work-item', item.itemId) : null,
    })),
  );
  const open = (
    await openPossibleDuplicates(c.env.DB, c.var.organizationScope, [row.personId])
  ).get(row.personId);
  let duplicate: PossibleDuplicateView | null = null;
  if (open) {
    const itemIds = new Map(open.mayBe.map(({ personId, itemId }) => [personId, itemId]));
    const inReach = await findPeople(c.env.DB, c.var.organizationScope, {
      sql: 'p.person_id IN (SELECT value FROM json_each(?))',
      binds: [JSON.stringify([...itemIds.keys()])],
    });
    duplicate = {
      ...open,
      mayBe: await Promise.all(
        inReach.map(async (person) => {
          const itemId = itemIds.get(person.personId);
          return {
            ...(await foundPersonView(c, person)),
            review: worksTheQueue && itemId ? await c.var.handles.issue('work-item', itemId) : null,
          };
        }),
      ),
      outOfReach: inReach.length < open.mayBe.length,
    };
  }
  const pending = await pendingTransferRequest(c.env.DB, row.personId);
  const handleIf = async (may: boolean, requestId: string) =>
    may ? c.var.handles.issue('transfer-request', requestId) : null;
  const transfer = pending && {
    ...pending,
    handle: await handleIf(worksTheQueue, pending.requestId),
    withdrawal: await handleIf(
      mayWithdrawTransfer(c.var.account, pending.requestingUnitId),
      pending.requestId,
    ),
  };
  const vitalStatuses = await vitalStatusVersions(c.env.DB, row.personId);
  const vitalStatus = vitalStatuses.at(-1);
  const registrationStatuses = (await registrationStatusVersions(c.env.DB, row.personId)).reverse();
  const canCorrectDeath = authorize(c.var.account, {
    permissions: REGISTRY_PERMISSIONS,
    action: DEATH_CORRECTION_ACTIONS.correct,
  }).allowed;
  const names = await displayNamesOf(
    c.env.DB,
    [
      // Everyone who recorded anything shown, linked Caregivers' numbers included.
      ...Object.values(records).flatMap((of) => of.map((record) => record?.recordedBy)),
      ...(numberRows ?? []).map((entry) => entry.recordedBy),
      ...more.careHistory.map((entry) => entry.recordedBy),
      transfer?.recordedBy,
      vitalStatus?.recordedBy,
      ...registrationStatuses.map((version) => version.recordedBy),
      duplicate?.openedBy,
      ...reviews.map((item) => item.openedBy),
      ...residences.map((entry) => entry.recordedBy),
      ...corrections.map((entry) => entry.recordedBy),
      ...adl.history.map((entry) => (entry.assessorKind === 'account' ? entry.assessor : null)),
    ].filter((userId): userId is string => typeof userId === 'string'),
  );
  const stamp = (recorded: RecordedRow) => stampOf(recorded, names);
  const [currentStatus, ...earlierStatuses] = registrationStatuses.map((version) => ({
    status: version.status,
    operation: statusOperationOf(version),
    effectiveOn: thaiDateOf(version.effectiveFrom),
    reason: version.reason,
    recorded: stamp(version),
  }));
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
    openItems: openItemsOf(row, reviews, duplicate, transfer, names),
    // Whether the page offers the Transfer request to this reader (#20); the server decides again.
    canRequestTransfer: mayRequestTransfer(c.var.account, row, transfer !== null),
    // The same of transferring them directly (#59).
    canTransfer: mayTransfer(c.var.account, row, transfer !== null),
    supportingUnits: supportingUnitsView(supporting, names),
    // The operation behind the Registration Status; null while it is the one registered with (#22).
    registrationStatusRecord: currentStatus?.operation ? currentStatus : null,
    // Every status before it, the latest first, with the day it took effect and why (ADR-0008).
    earlierRegistrationStatuses: earlierStatuses,
    // What should end for someone who moved out, and has not yet (#22).
    movedOut:
      row.registrationStatus === 'moved_out'
        ? {
            checklist: movedOutChecklist(await factsInEffect(c.env.DB, row.personId)),
            // Whether this reader can no longer open the page once the unit responsible ends.
            endsYourAccess: c.var.organizationScope.kind === 'service-units',
          }
        : null,
    statusChangesOffered: statusChangesOffered(c.var.account, row),
    // A Module's reason for them to be in the registry, which no review overrules (#22, #114).
    temporaryReasonStands: (await temporaryReasonsOf(c.env.DB, row.personId)).some(
      ({ ended }) => !ended,
    ),
    // The report, confirmation or correction behind the Vital Status; null while none was made (#21).
    vitalStatusRecord:
      vitalStatus && vitalStatus.operation !== null
        ? {
            operation: vitalStatus.operation,
            effectiveOn: thaiDateOf(vitalStatus.effectiveFrom),
            source: vitalStatus.source,
            reason: vitalStatus.reason,
            recorded: stamp(vitalStatus),
          }
        : null,
    // Whether the page offers this reader to correct a death (#21); the server decides again.
    canCorrectDeath,
    // What a corrected death ended, for the office to restore item by item (#21).
    deathCorrection: canCorrectDeath
      ? await deathCorrectionView(c, row.personId, vitalStatuses)
      : null,
    // Which Modules have ended their enrollment since the death, for the office that follows it up (#21).
    endingEnrollments: worksTheQueue
      ? (
          await lifecycleProgress(c.env.DB, 'end-active-enrollments', {
            personId: row.personId,
            // Of the latest death alone: what an earlier one was confirmed for says nothing of it.
            aggregateVersion: vitalStatuses.findLast(
              ({ operation }) => operation === 'death_confirmation',
            )?.version,
          })
        ).map((progress) => ({
          ...progress,
          moduleName: c.var.moduleNames.get(progress.moduleId) ?? progress.moduleId,
        }))
      : [],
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
      reviews,
      // Nothing is left to complete about someone who died (#21) or is not Active (#22).
      row.vitalStatus === 'deceased' || row.registrationStatus !== 'active'
        ? []
        : await sectionsToComplete(c.env.DB, row.personId),
    ),
  };
}
