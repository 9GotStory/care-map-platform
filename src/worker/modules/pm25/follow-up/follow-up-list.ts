import { itemTypeKey } from '@shared/schemas/data-quality';
import type { FollowUpSort } from '@shared/schemas/pm25-follow-up';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import {
  batchesOf,
  byPerson,
  caregiverContactOf,
  type ListReader,
  type PersonDwelling,
  type PersonSummary,
  type PrimaryResponsibleUnit,
} from '../../registry/public-contract';
import { monitoredNow } from '../enrollment/enrollment-repository';
import { standingBy, type FollowUpStanding, type MonitoringRecord } from './follow-up-state';
import { monitoringRecordsIn } from './monitoring-record-repository';

/** A Person on the list, with what their place in it goes by. */
export interface ListMember {
  /** The Canonical Person ID, whichever the enrolment was recorded under. */
  personId: string;
  summary: PersonSummary;
  /** Of the Primary Residence; null when none is recorded, which never drops anyone (story 38). */
  dwelling: PersonDwelling | null;
  responsibleUnit: PrimaryResponsibleUnit;
  /** Their Monitoring Records in the episode, whichever ID each was made under. */
  records: MonitoringRecord[];
  followUp: FollowUpStanding;
}

/** The episode a list belongs to: its ID, and the subdistricts of its area as it stands. */
export interface ListedEpisode {
  episodeId: string;
  subdistrictCodes: readonly string[];
}

/** Names in Thai alphabetical order. */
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
 * The Canonical Person ID of each of these this reader reaches, so that one Person merged
 * from two is one here, whichever ID a record was made under (BEH-018).
 */
async function canonicalIdsOf(
  { registry, context }: ListReader,
  personIds: readonly string[],
): Promise<Map<string, string>> {
  const answers = await Promise.all(
    batchesOf([...new Set(personIds)]).map((batch) =>
      registry.canonicalPersons(context, { personIds: batch }),
    ),
  );
  return new Map(
    answers.flat().map(({ personId, canonicalPersonId }) => [personId, canonicalPersonId]),
  );
}

/**
 * Everyone under Individual Monitoring in the episode's subdistricts whom this reader reaches,
 * and those who may be there because their Primary Residence is not recorded. Worked out on
 * each request from the registry as it stands, so a Relocation shows at once (Spec #3, The
 * follow-up list).
 */
export async function membersOf(
  reader: ListReader,
  { episodeId, subdistrictCodes }: ListedEpisode,
): Promise<ListMember[]> {
  const { db, registry, context } = reader;
  const [monitored, records] = await Promise.all([
    monitoredNow(db),
    monitoringRecordsIn(db, episodeId),
  ]);
  const canonicalIds = await canonicalIdsOf(reader, [
    ...monitored,
    ...records.map(({ personId }) => personId),
  ]);
  const standing = new Set(monitored.flatMap((personId) => canonicalIds.get(personId) ?? []));
  const members: ListMember[] = [];
  for (const personIds of batchesOf([...standing])) {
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
      const ownRecords = records.filter((record) => canonicalIds.get(record.personId) === personId);
      members.push({
        personId,
        summary,
        dwelling,
        responsibleUnit,
        records: ownRecords,
        followUp: standingBy(ownRecords),
      });
    }
  }
  return members;
}

/** Where a Person stands as staff read it: the state, and the last follow-up with its dated stamp. */
export const followUpViewOf = (
  { state, last }: FollowUpStanding,
  names: ReadonlyMap<string, string>,
  units: readonly { serviceUnitId: string; name: string }[],
) => ({
  state,
  last: last && {
    result: last.result,
    channel: last.channel,
    recorded: recordedStampOf(last, names, units),
  },
});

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
          /** How far to trust where it is; the map alone holds the position. */
          locationState: dwelling.locationState,
        },
        responsibleUnit,
        medicalDeviceDependency: summary.medicalDeviceDependency,
        contactNumbers: contact.contactNumbers,
        caregiver: caregiverContactOf(contact),
        followUp: followUpViewOf(followUp, names, units),
        // What about them waits for the office to review: flagged, never hiding anyone (#55).
        dataQualityReviews: (reviews.get(personId)?.items ?? []).map(itemTypeKey),
      },
    ];
  });
}
