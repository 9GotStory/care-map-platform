import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AppEnv } from '../../../platform/http/app-env';
import { calendarDaysSince } from '../../../platform/thai-calendar';
import { ageFrom } from '../people/person-age';
import { findPersons, responsibleUnitOf } from '../people/person-repository';
import { stampOf } from '../people/stamp';
import { addressVersions, isVillageItem, villageConflictView } from './village-conflict';
import {
  peopleAbout,
  type WorkItemEvidence,
  type WorkItemQueue,
  type WorkItemRow,
} from './work-item-repository';

/** The decision that resolved an item: its outcome, why, who and when (story 12). */
function resolutionOf<Q extends WorkItemQueue>(item: WorkItemRow<Q>, names: Map<string, string>) {
  const { outcome, reason, decidedAt, decidedBy, operation } = item;
  if (outcome === null || reason === null || decidedAt === null || decidedBy === null) return null;
  return {
    outcome,
    reason,
    decided: stampOf({ recordedAt: decidedAt, recordedBy: decidedBy }, names),
    operation,
  };
}

/** An item itself, whichever queue holds it: where it came from, its state and its decision. */
export function itemStanding<Q extends WorkItemQueue>(
  item: WorkItemRow<Q>,
  names: Map<string, string>,
  now: number,
) {
  const resolution = resolutionOf(item, names);
  return {
    origin: item.origin,
    state: resolution ? ('resolved' as const) : ('open' as const),
    opened: stampOf({ recordedAt: item.openedAt, recordedBy: item.openedBy }, names),
    waitedDays: resolution ? null : calendarDaysSince(item.openedAt, now),
    resolution,
  };
}

/**
 * An item's resolution view (Spec #4 stories 8, 41): why it exists, the values that
 * disagree with where each came from, and everyone it is about as they stand now. No
 * identifier is in it: the registry holds none until #13, which brings them masked.
 */
export async function itemView(c: Context<AppEnv>, item: WorkItemRow<'data_quality_review'>) {
  const db = c.env.DB;
  const dwellingId = item.subjectKind === 'dwelling' ? item.subjectId : null;
  const versions = dwellingId === null ? [] : await addressVersions(db, dwellingId);
  const people = await findPersons(db, await peopleAbout(db, item.itemId), c.var.organizationScope);
  const names = await displayNamesOf(
    db,
    [item.openedBy, item.decidedBy, ...versions.map((version) => version.recordedBy)].filter(
      (userId) => userId !== null,
    ),
  );
  return {
    item: {
      ownerModuleId: item.ownerModuleId,
      itemType: item.itemType,
      ...itemStanding(item, names, c.var.now()),
    },
    // What a confirmation is made for: the Dwelling's address as it is shown here.
    version: versions.at(-1)?.version ?? null,
    subject: {
      kind: item.subjectKind,
      handle: dwellingId && (await c.var.handles.issue('dwelling', dwellingId)),
    },
    // Another Module's evidence is its own to show (#56); here, only the records it came from.
    conflict: isVillageItem(item)
      ? await villageConflictView(c, item, versions, names)
      : {
          kind: 'owned_elsewhere' as const,
          sourceRecords: (JSON.parse(item.evidenceJson) as WorkItemEvidence[]).flatMap(
            ({ sourceRecord }) => sourceRecord ?? [],
          ),
        },
    people: await Promise.all(
      people.map(async (person) => ({
        handle: await c.var.handles.issue('person', person.personId),
        fullName: person.fullName,
        age: ageFrom(person, c.var.now()),
        responsibleUnit: responsibleUnitOf(person),
        registrationStatus: person.registrationStatus,
        vitalStatus: person.vitalStatus,
      })),
    ),
  };
}
