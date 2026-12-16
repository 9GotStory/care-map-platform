import { itemTypeKey } from '@shared/schemas/data-quality';
import type { FollowUpSort } from '@shared/schemas/pm25-follow-up';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import type { AuthorizationContext } from '../../../platform/authorization/authorization';
import {
  batchesOf,
  type PersonCareNetworkContact,
  type PersonDwelling,
  type PersonSummary,
  type PrimaryResponsibleUnit,
  type RegistryContract,
} from '../../registry/public-contract';
import { monitoredNow } from '../enrollment/enrollment-repository';
import { standingBy, type FollowUpStanding } from './follow-up-state';
import { monitoringRecordsIn } from './monitoring-record-repository';

/** Who a list is read for, and from where: one request's reach, and no further. */
export interface ListReader {
  db: D1Database;
  registry: RegistryContract;
  context: AuthorizationContext;
}

const byPerson = <T extends { personId: string }>(rows: readonly T[]) =>
  new Map(rows.map((row) => [row.personId, row]));

/** A Person on the list, with what their place in it goes by. */
export interface ListMember {
  personId: string;
  summary: PersonSummary;
  /** Of the Primary Residence; null when none is recorded, which never drops anyone (story 38). */
  dwelling: PersonDwelling | null;
  responsibleUnit: PrimaryResponsibleUnit;
  followUp: FollowUpStanding;
}

/** The episode a list belongs to: its ID, and the subdistricts of its area as it stands. */
export interface ListedEpisode {
  episodeId: string;
  subdistrictCodes: readonly string[];
}

const thai = new Intl.Collator('th');

type Order = (a: ListMember, b: ListMember) => number;

/**
 * By subdistrict, village and name: an order to find people in, never one of urgency, as
 * nothing is due (Spec #3 story 35). A village's code begins with its subdistrict's.
 */
const byPlace: Order = (a, b) =>
  (a.dwelling?.villageCode ?? '').localeCompare(b.dwelling?.villageCode ?? '') ||
  thai.compare(a.summary.fullName, b.summary.fullName) ||
  a.personId.localeCompare(b.personId);

/** By when each was last followed up in the episode; never is longest ago of all. */
const byLastFollowUp: Order = (a, b) =>
  (a.followUp.last?.effectiveAt ?? '').localeCompare(b.followUp.last?.effectiveAt ?? '');

const ORDER: Record<FollowUpSort, Order> = {
  place: byPlace,
  longest_ago: (a, b) => byLastFollowUp(a, b) || byPlace(a, b),
  latest: (a, b) => byLastFollowUp(b, a) || byPlace(a, b),
};

/** In this order, those whose Primary Residence is not recorded after everyone else. */
export const inOrder = (members: readonly ListMember[], sort: FollowUpSort): ListMember[] =>
  members.toSorted(
    (a, b) => Number(a.dwelling === null) - Number(b.dwelling === null) || ORDER[sort](a, b),
  );

/**
 * Everyone under Individual Monitoring in the episode's subdistricts whom this reader reaches,
 * and those who may be there because their Primary Residence is not recorded. Worked out on
 * each request from the registry as it stands, so a Relocation shows at once (Spec #3, The
 * follow-up list).
 */
export async function membersOf(
  { db, registry, context }: ListReader,
  { episodeId, subdistrictCodes }: ListedEpisode,
): Promise<ListMember[]> {
  const members: ListMember[] = [];
  const records = await monitoringRecordsIn(db, episodeId);
  for (const personIds of batchesOf(await monitoredNow(db))) {
    const states = await registry.personStates(context, { personIds });
    // An enrolment may outlast its Person's place here until it is ended (#52).
    const lookedAfter = states.filter(
      ({ registrationStatus, vitalStatus }) =>
        registrationStatus === 'active' && vitalStatus !== 'deceased',
    );
    const homes = byPerson(
      await registry.dwellings(context, {
        personIds: lookedAfter.map(({ personId }) => personId),
      }),
    );
    const placed = lookedAfter
      .map(({ personId }) => ({ personId, dwelling: homes.get(personId) ?? null }))
      .filter(
        ({ dwelling }) => dwelling === null || subdistrictCodes.includes(dwelling.subdistrictCode),
      );
    const batch = { personIds: placed.map(({ personId }) => personId) };
    const [summaries, units] = await Promise.all([
      registry.personSummaries(context, batch).then(byPerson),
      registry.responsibleUnits(context, batch).then(byPerson),
    ]);
    for (const { personId, dwelling } of placed) {
      const summary = summaries.get(personId);
      const responsibleUnit = units.get(personId)?.responsibleUnit;
      // Someone who left the reader's reach between two reads is left out whole.
      if (!summary || !responsibleUnit) continue;
      const followUp = standingBy(records.filter((record) => record.personId === personId));
      members.push({ personId, summary, dwelling, responsibleUnit, followUp });
    }
  }
  return members;
}

/** Not recorded, No Caregiver, or recorded: then how to reach the Primary Caregiver, if one is set. */
function caregiverOf({ caregiver, primaryCaregiver }: PersonCareNetworkContact) {
  if (caregiver.state !== 'recorded') return { state: caregiver.state };
  return {
    state: caregiver.state,
    primary: primaryCaregiver && {
      role: primaryCaregiver.role,
      contactNumbers: primaryCaregiver.contactNumbers,
    },
  };
}

/** The rows of these members: what it takes to judge whom to contact next (Spec #3 story 33). */
export async function rowsOf(
  { db, registry, context }: ListReader,
  members: readonly ListMember[],
) {
  const batch = { personIds: members.map(({ personId }) => personId) };
  const [contacts, reviews, names, units] = await Promise.all([
    registry.careNetworkContact(context, batch).then(byPerson),
    registry.openDataQualityItems(context, batch).then(byPerson),
    displayNamesOf(
      db,
      members.flatMap(({ followUp: { last } }) => (last ? [last.enteredBy] : [])),
    ),
    registry.serviceUnitNames(context),
  ]);
  return members.flatMap(({ personId, summary, dwelling, responsibleUnit, followUp }) => {
    const contact = contacts.get(personId);
    if (!contact) return [];
    const { state, last } = followUp;
    return [
      {
        personId,
        fullName: summary.fullName,
        age: summary.age,
        residence: dwelling && {
          village: {
            code: dwelling.villageCode,
            villageNumber: dwelling.villageNumber,
            name: dwelling.villageName,
          },
          subdistrictName: dwelling.subdistrictName,
        },
        responsibleUnit,
        medicalDeviceDependency: summary.medicalDeviceDependency,
        contactNumbers: contact.contactNumbers,
        caregiver: caregiverOf(contact),
        followUp: {
          state,
          last: last && {
            result: last.result,
            channel: last.channel,
            recorded: recordedStampOf(last, names, units),
          },
        },
        // What about them waits for the office to review: flagged, never hiding anyone (#55).
        dataQualityReviews: (reviews.get(personId)?.items ?? []).map(itemTypeKey),
      },
    ];
  });
}
