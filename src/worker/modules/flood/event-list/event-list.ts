import { itemTypeKey } from '@shared/schemas/data-quality';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import type { Refusal } from '../../../platform/http/refusal';
import {
  batchesOf,
  byPerson,
  caregiverContactOf,
  type ListReader,
  type LocationsByPerson,
  type MedicalDeviceDependency,
  type PersonDwelling,
  type PersonState,
  type PrimaryResponsibleUnit,
} from '../../registry/public-contract';
import { isFloodEligible } from '../enrollment/enrollment-criteria';
import { emergencyEnrolledIn, enrolledAmong } from '../enrollment/enrollment-repository';
import { EVACUATION_STATUSES, type EvacuationStatus } from '@shared/schemas/evacuation-status';
import type { EventListSort } from '@shared/schemas/flood-event';
import {
  recordsByPerson,
  statusBy,
  type StatusRecord,
} from '../evacuation-status/evacuation-status';
import { statusRecordsOf } from '../evacuation-status/status-repository';
import { statusesFrom } from '../evacuation-status/status-view';
import { personsInArea } from '../events/area-persons';
import type { PriorityCriteria } from '../priority/criteria';
import { byPriority } from '../priority/evacuation-priority';
import { overridesInForce, type OverrideInForce } from '../priority/override-repository';
import { overrideViewsOf } from '../priority/override-view';
import { prioritiesOf } from '../priority/priorities';
import { recordedIdsOf, type CanonicalByRecordedId } from '../recorded-ids';
import type { CalculatedPriority } from '@shared/schemas/evacuation-priority';

/** A Person on the list, with the facts that put them there. */
export interface ListMember {
  personId: string;
  dwelling: PersonDwelling;
  eligible: boolean;
  /** Medical Device Dependency: recorded means that there is one. */
  devices: MedicalDeviceDependency['state'];
  /** In this event only; an enrollment found during another one is an ordinary one here. */
  enrollment: 'emergency' | 'enrolled' | 'not_enrolled';
}

/** A member with what the list is counted and filtered by: whose they are, and where their evacuation stands. */
export interface StandingMember extends ListMember {
  responsibleUnit: PrimaryResponsibleUnit;
  /** Every one of theirs in the event. */
  records: readonly StatusRecord[];
  status: EvacuationStatus;
  /** Worked out under the criteria in force as the list is read, never stored as typed (BEH-040). */
  priority: CalculatedPriority;
  /** The Priority Override in force in this event, which leaves the calculated value as it is. */
  override: OverrideInForce | undefined;
}

/** The event a list belongs to: its ID, and the villages of its area as it stands. */
export interface ListedEvent {
  eventId: string;
  villageCodes: readonly string[];
}

/**
 * Who of this batch, all of them in the area, is on the list: under Flood enrollment, or
 * Flood-Eligible with a Dwelling Not Assessed, so that unknown exposure never removes
 * anyone (ADR-0023, amendment). No Dwelling is assessed until #39.
 */
async function membersAmong(
  { db, registry, context }: ListReader,
  dwellings: readonly PersonDwelling[],
  emergency: ReadonlySet<string>,
  ids: CanonicalByRecordedId,
): Promise<ListMember[]> {
  const batch = { personIds: dwellings.map(({ personId }) => personId) };
  const [memberships, dependencies, enrolled] = await Promise.all([
    registry.memberships(context, batch).then(byPerson),
    registry.medicalDeviceDependencies(context, batch).then(byPerson),
    enrolledAmong(db, ids),
  ]);
  return dwellings.flatMap((dwelling) => {
    const { personId } = dwelling;
    const membership = memberships.get(personId);
    const dependency = dependencies.get(personId);
    if (!membership || !dependency) return [];
    const eligible = isFloodEligible({ ...membership, ...dependency });
    const enrollment = emergency.has(personId)
      ? 'emergency'
      : enrolled.has(personId)
        ? 'enrolled'
        : 'not_enrolled';
    return eligible || enrollment !== 'not_enrolled'
      ? [
          {
            personId,
            dwelling,
            eligible,
            devices: dependency.medicalDeviceDependency.state,
            enrollment,
          },
        ]
      : [];
  });
}

/**
 * Why a record stands for nobody to evacuate, if it does: a Deceased Person, or one Registered
 * in Error (Product Owner, 2026-12-15, #116 and #28).
 */
export function nobodyToEvacuate({
  registrationStatus,
  vitalStatus,
}: Pick<PersonState, 'registrationStatus' | 'vitalStatus'>):
  'deceased' | 'registered_in_error' | undefined {
  if (vitalStatus === 'deceased') return 'deceased';
  return registrationStatus === 'registered_in_error' ? 'registered_in_error' : undefined;
}

/** Whether a Dwelling is in an event's area as it stands. */
export const isInArea = (
  { villageCodes }: Pick<ListedEvent, 'villageCodes'>,
  { villageCode }: Pick<PersonDwelling, 'villageCode'>,
) => villageCodes.includes(villageCode);

/**
 * The Dwellings of those of this batch who are in the area only by their Emergency
 * Enrollment: not Active, so "Persons by area" leaves them out.
 */
async function dwellingsByEnrollment(
  { registry, context }: ListReader,
  villageCodes: readonly string[],
  personIds: readonly string[],
): Promise<PersonDwelling[]> {
  const states = await registry.personStates(context, { personIds });
  const stillThere = states.filter((state) => !nobodyToEvacuate(state));
  const dwellings = await registry.dwellings(context, {
    personIds: stillThere.map(({ personId }) => personId),
  });
  return dwellings.filter((dwelling) => isInArea({ villageCodes }, dwelling));
}

/** The Canonical Person IDs of those with an Emergency Enrollment in this event whom this reader reaches. */
async function inEmergency(
  { db, registry, context }: ListReader,
  eventId: string,
): Promise<Set<string>> {
  const canonical = new Set<string>();
  for (const personIds of batchesOf(await emergencyEnrolledIn(db, eventId))) {
    for (const { canonicalPersonId } of await registry.canonicalPersons(context, { personIds })) {
      canonical.add(canonicalPersonId);
    }
  }
  return canonical;
}

/** Where one Person in the area lives, and whose they are: one for each of them. */
export interface Home {
  dwellingId: string;
  responsibleUnit: PrimaryResponsibleUnit;
}

/** What a list holds for one reader: its members in order, and everyone's home in the area. */
export interface EventMembers {
  members: StandingMember[];
  /** Of everyone in the area this reader reaches, on the list or not, so an empty list never reads as "nobody at risk". */
  homes: Home[];
}

/**
 * By village, then by house number as people count them: an order to find people in, never one
 * of urgency. It is the list's order while no Evacuation Priority criteria are in force, until the
 * health officer supplies one (OI-25; Product Owner, 2026-12-15 and 2026-12-19), and the order
 * within each priority under criteria.
 */
const houseNumbers = new Intl.Collator('th', { numeric: true });
const byPlace = (a: ListMember, b: ListMember) =>
  a.dwelling.villageCode.localeCompare(b.dwelling.villageCode) ||
  houseNumbers.compare(a.dwelling.houseNumber, b.dwelling.houseNumber) ||
  a.personId.localeCompare(b.personId);

/**
 * Everyone on the event's list whom this reader reaches, read from the registry a batch at a
 * time. Every page of the list reads the whole area: the order, the total and the Dwellings
 * Not Assessed all need everyone, and who is on it is never kept apart from the registry.
 */
export async function membersOf(
  reader: ListReader,
  { eventId, villageCodes }: ListedEvent,
  criteria: PriorityCriteria | undefined,
): Promise<EventMembers> {
  const { db, registry, context } = reader;
  const emergency = await inEmergency(reader, eventId);
  const notYetMet = new Set(emergency);
  const recordedIds = new Map<string, string>();
  const members: ListMember[] = [];
  const unitOf = new Map<string, PrimaryResponsibleUnit>();
  const homes: Home[] = [];
  const add = async (dwellings: readonly PersonDwelling[]) => {
    const personIds = dwellings.map(({ personId }) => personId);
    const ids = await recordedIdsOf(reader, personIds);
    ids.forEach((personId, id) => recordedIds.set(id, personId));
    const [units, among] = await Promise.all([
      registry.responsibleUnits(context, { personIds }),
      membersAmong(reader, dwellings, emergency, ids),
    ]);
    units.forEach(({ personId, responsibleUnit }) => unitOf.set(personId, responsibleUnit));
    for (const { personId, dwellingId } of dwellings) {
      const responsibleUnit = unitOf.get(personId);
      if (responsibleUnit) homes.push({ dwellingId, responsibleUnit });
    }
    members.push(...among);
  };
  for await (const personIds of personsInArea(registry, context, villageCodes)) {
    personIds.forEach((personId) => notYetMet.delete(personId));
    await add(await registry.dwellings(context, { personIds }));
  }
  for (const batch of batchesOf([...notYetMet])) {
    await add(await dwellingsByEnrollment(reader, villageCodes, batch));
  }
  const personIds = members.map(({ personId }) => personId);
  const [statusRecords, priorities, overrides] = await Promise.all([
    statusRecordsOf(db, eventId, recordedIds),
    prioritiesOf(reader, personIds, criteria),
    overridesInForce(db, eventId, recordedIds),
  ]);
  const recordsOf = recordsByPerson(statusRecords);
  const standing: StandingMember[] = members.sort(byPlace).flatMap((member) => {
    const responsibleUnit = unitOf.get(member.personId);
    const priority = priorities.get(member.personId);
    // Someone who left the reader's reach between two reads is left out whole.
    if (!responsibleUnit || !priority) return [];
    const records = recordsOf(member.personId);
    const status = statusBy(records);
    const override = overrides.get(member.personId);
    return [{ ...member, responsibleUnit, records, status, priority, override }];
  });
  // Without criteria the list stays an order to find people in, never one of urgency (OI-25).
  return { members: criteria ? standing.sort(byPriority(criteria)) : standing, homes };
}

/** What it takes to say whether a Person is on the event's list, and whose they are. */
export const LIST_FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
export const PERSON_NOT_FOUND: Refusal = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
};

/**
 * Whether this Person is on the event's list as it stands, by the rules membersOf reads it
 * with; `out_of_reach` for one this reader may not know of, as for one who never existed.
 */
export async function standingOnList(
  reader: ListReader,
  { eventId, villageCodes }: ListedEvent,
  personId: string,
): Promise<'listed' | 'not_listed' | 'out_of_reach'> {
  const { registry, context } = reader;
  const batch = { personIds: [personId] };
  const [state] = await registry.personStates(context, batch);
  if (!state) return 'out_of_reach';
  const emergency = await inEmergency(reader, eventId);
  // "Persons by area" answers for the Active, not Deceased; anyone else is there by enrollment.
  const counted = state.registrationStatus === 'active' && state.vitalStatus !== 'deceased';
  const dwellings = counted
    ? (await registry.dwellings(context, batch)).filter((dwelling) =>
        isInArea({ villageCodes }, dwelling),
      )
    : await dwellingsByEnrollment(
        reader,
        villageCodes,
        emergency.has(personId) ? batch.personIds : [],
      );
  const ids = await recordedIdsOf(reader, batch.personIds);
  const members = await membersAmong(reader, dwellings, emergency, ids);
  return members.length > 0 ? 'listed' : 'not_listed';
}

/** The fields it takes to say whether an event holds anyone: where people live and whether they are still there. */
export const HOLDS_FIELDS: readonly ProtectedField[] = ['identity', 'residence'];

/**
 * Whether the event's area holds anyone this reader reaches, on the list or not: a unit
 * whose people are all still to be assessed or enrolled has work in it too.
 */
export async function holdsAnyone(
  reader: ListReader,
  { eventId, villageCodes }: ListedEvent,
): Promise<boolean> {
  const { db, registry, context } = reader;
  const page = { number: 1, size: 1 };
  const { personIds } = await registry.personsByArea(context, { villageCodes, page });
  if (personIds.length > 0) return true;
  for (const batch of batchesOf(await emergencyEnrolledIn(db, eventId))) {
    if ((await dwellingsByEnrollment(reader, villageCodes, batch)).length > 0) return true;
  }
  return false;
}

/** The rows of these members: what is needed to act, and every gap as what it is (Spec #2 story 19). */
export async function rowsOf(
  reader: ListReader,
  members: readonly StandingMember[],
  /** Read once for the rows and the map, so that the two never place anyone differently (#32). */
  locations: LocationsByPerson,
) {
  const { registry, context } = reader;
  const batch = { personIds: members.map(({ personId }) => personId) };
  const [summaries, contacts, reviews, statusOf, overrides] = await Promise.all([
    registry.personSummaries(context, batch).then(byPerson),
    registry.careNetworkContact(context, batch).then(byPerson),
    registry.openDataQualityItems(context, batch).then(byPerson),
    statusesFrom(
      reader,
      members.flatMap(({ records }) => records),
    ),
    overrideViewsOf(
      reader,
      members.flatMap(({ override }) => (override ? [override] : [])),
    ),
  ]);
  return members.flatMap(
    ({ personId, dwelling, eligible, enrollment, responsibleUnit, priority }) => {
      const summary = summaries.get(personId);
      const location = locations.get(personId);
      const contact = contacts.get(personId);
      // Someone who left the reader's reach between two reads is left out whole, never half shown.
      if (!summary || !location || !contact) return [];
      return [
        {
          personId,
          fullName: summary.fullName,
          age: summary.age,
          houseNumber: dwelling.houseNumber,
          // Of the Dwelling that put them on the list, which a summary may have none of.
          village: {
            code: dwelling.villageCode,
            villageNumber: dwelling.villageNumber,
            name: dwelling.villageName,
          },
          subdistrictName: dwelling.subdistrictName,
          location,
          responsibleUnit,
          medicalDeviceDependency: summary.medicalDeviceDependency,
          caregiver: caregiverContactOf(contact),
          // Three separate facts, never folded into one (Spec #2, Eligibility and enrollment).
          eligible,
          enrollment,
          // No Flood Exposure Assessment can be recorded yet (#39), so no Dwelling is assessed.
          dwellingAssessment: 'not_assessed' as const,
          // As calculated, never altered; an override stands beside it (ADR-0023, story 57).
          priority,
          priorityOverride: overrides.get(personId) ?? null,
          // No Evacuation Plan can be recorded yet (#40). Once one can, its place comes chosen in an update.
          plannedEvacuationLocation: null as { locationId: string } | null,
          evacuationStatus: statusOf(personId),
          // What about them waits for the office to review: flagged, never hiding anyone (#55).
          dataQualityReviews: (reviews.get(personId)?.items ?? []).map(itemTypeKey),
        },
      ];
    },
  );
}

const names = new Intl.Collator('th');

/**
 * These members sorted by another column than the order they come in, which breaks every tie,
 * so each keeps their order number (story 29). Statuses go as they are always counted.
 */
export async function sortedBy(
  { registry, context }: ListReader,
  members: readonly StandingMember[],
  sort: EventListSort,
): Promise<StandingMember[]> {
  const ordered = [...members];
  if (sort === 'status') {
    const rankOf = ({ status }: StandingMember) => EVACUATION_STATUSES.indexOf(status);
    return ordered.sort((a, b) => rankOf(a) - rankOf(b));
  }
  if (sort === 'name') {
    const fullNames = new Map<string, string>();
    for (const personIds of batchesOf(members.map(({ personId }) => personId))) {
      for (const { personId, fullName } of await registry.personSummaries(context, { personIds })) {
        fullNames.set(personId, fullName);
      }
    }
    const nameOf = ({ personId }: StandingMember) => fullNames.get(personId) ?? '';
    return ordered.sort((a, b) => names.compare(nameOf(a), nameOf(b)));
  }
  return ordered;
}
