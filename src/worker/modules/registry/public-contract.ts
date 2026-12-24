import type { Context } from 'hono';
import type { DependencyLevel, VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { CaregiverRole } from '@shared/schemas/care-network';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import type {
  DwellingLocation,
  LocationState,
  NewDwelling,
  RegisterInEmergency,
  RegistrationStatus,
  VitalStatus,
} from '@shared/schemas/person';
import type { AuthorizationContext } from '../../platform/authorization/authorization';
import type { LocationsByPerson } from './contract/dwelling-map';
import type { MembershipRequestOutcome } from './people/membership-request';
import type { Age } from './people/person-age';
import type { GivenAlias } from './aliases/alias-repository';
import type { RaisedItem, RaisedPair } from './work-items/work-item-repository';
import type { AppEnv } from '../../platform/http/app-env';
import type { PublicContracts } from '../../platform/modules/public-contract';
import type { ExpectedRefusal, ModuleChange } from '../../platform/transactions';

/**
 * The registry's Public Contract for Feature Modules (ADR-0013, #24): the only
 * part of the registry another Module may import. Every call of RegistryContract carries the
 * AuthorizationContext the central service issued for the request, and the
 * registry applies its Organization Scope inside each query. Persons are named
 * by Person ID here; a Module's own routes give the browser handles instead.
 */

export { dwellingMapOf, type LocationsByPerson } from './contract/dwelling-map';

/**
 * Subdistrict codes held (#100, ADR-0043): what the platform checks the Geographic Scope against
 * before anyone is signed in, so it alone carries no AuthorizationContext (BEH-062). It answers
 * administrative codes and nothing else; a Module asks RegistryContract instead.
 */
export { listSubdistrictCodes as subdistrictCodesHeld } from './master-data/master-data-repository';

export const REGISTRY_CONTRACT = REGISTRY_MODULE.moduleId;

/** The most Persons one page or one batch holds. */
export const CONTRACT_LIMIT = 100;

/** These Persons, as many at a time as one batched query answers. */
export function batchesOf(personIds: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let start = 0; start < personIds.length; start += CONTRACT_LIMIT) {
    batches.push(personIds.slice(start, start + CONTRACT_LIMIT));
  }
  return batches;
}

/** Which page, counted from 1, of at most CONTRACT_LIMIT Persons. */
export interface PageRequest {
  number: number;
  size: number;
}

/** One page of Person IDs, and whether another page follows. */
export interface PersonIdPage {
  personIds: string[];
  hasMore: boolean;
}

/** The Persons one batched query is about, at most CONTRACT_LIMIT of them. */
export interface PersonBatch {
  personIds: readonly string[];
}

/**
 * What a batched query says when the Person ID it was asked by was merged away (BEH-018,
 * #113): the row is the Canonical Person ID's, under the ID asked, so that a Module finds it
 * by the ID it recorded. Asked by both IDs, it answers both. Absent for an ID that stands.
 */
export interface MaybeAlias {
  /** The Canonical Person ID. */
  aliasOf?: string;
}

/**
 * A Person's Medical Device Dependency (#16): not recorded, No Device, or the
 * devices in effect from the declared list. Never one passed off as another.
 */
export type MedicalDeviceDependency =
  { state: 'not_recorded' } | { state: 'none' } | { state: 'recorded'; devices: MedicalDevice[] };

/**
 * Who a Person is, as a Feature Module shows them: what the registry holds
 * (Product Owner, 2026-12-14), devices included (#16). Care Network contact are
 * read through careNetworkContact, behind Field-level Access to contact numbers.
 */
export interface PersonSummary extends MaybeAlias {
  personId: string;
  fullName: string;
  /** As of today, and what it rests on; null when neither a birth date nor an age is known. */
  age: Age | null;
  /** The village of the Primary Residence; null while no Residence is in effect (#21). */
  village: { code: string; villageNumber: number; name: string } | null;
  /**
   * From the Current Assessment: Not Assessed, Assessment Unknown, or the Dependency
   * Level, provisional while its criteria are (OI-24). Never one passed off as another.
   */
  adl:
    | { state: 'not_assessed' }
    | { state: 'unknown' }
    | { state: 'assessed'; level: DependencyLevel; provisional: boolean };
  medicalDeviceDependency: MedicalDeviceDependency;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

/** The Dwelling of a Person's Primary Residence: its address, and whether its location is known. */
export interface PersonDwelling extends MaybeAlias {
  personId: string;
  dwellingId: string;
  houseNumber: string;
  villageCode: string;
  villageNumber: number;
  villageName: string;
  subdistrictCode: string;
  subdistrictName: string;
  locationState: LocationState;
}

/**
 * Where the Dwelling of a Person's Primary Residence is (#28), and how far to trust it:
 * apart from PersonDwelling, so that only a call that needs the position reads it.
 */
export interface PersonDwellingLocation extends MaybeAlias {
  personId: string;
  location: DwellingLocation;
}

/** The Primary Responsible Unit, or Unassigned (ADR-0007). */
export type PrimaryResponsibleUnit =
  { kind: 'unit'; serviceUnitId: string; name: string } | { kind: 'unassigned' };

export interface PersonResponsibleUnit extends MaybeAlias {
  personId: string;
  responsibleUnit: PrimaryResponsibleUnit;
}

/** A Vulnerability Membership a Person holds now, and the day it began. */
export interface CurrentMembership {
  vulnerabilityGroup: VulnerabilityGroup;
  since: string;
}

export interface PersonDeviceDependency extends MaybeAlias {
  personId: string;
  medicalDeviceDependency: MedicalDeviceDependency;
}

/**
 * One device a Person relies on, or relied on, as the registry recorded it (#44): entryId
 * never changes, so a Module may cite the entry and keep no health data of its own.
 */
export interface MedicalDeviceEntry {
  entryId: string;
  device: MedicalDevice;
  since: string;
  /** When it was ended, or null while it is relied on. */
  until: string | null;
}

export interface PersonDeviceEntries extends MaybeAlias {
  personId: string;
  entries: MedicalDeviceEntry[];
}

export interface PersonMemberships extends MaybeAlias {
  personId: string;
  memberships: CurrentMembership[];
}

/**
 * Who to call about a Person (#16), behind Field-level Access to contact numbers:
 * their own numbers in use; Caregiver Not Recorded, No Caregiver or Caregivers
 * recorded, never one passed off as another; and the Primary Caregiver, if one is
 * set, with their numbers. Numbers are digits only.
 */
export interface PersonCareNetworkContact extends MaybeAlias {
  personId: string;
  contactNumbers: string[];
  caregiver: { state: 'not_recorded' } | { state: 'no_caregiver' } | { state: 'recorded' };
  primaryCaregiver: { name: string; role: CaregiverRole; contactNumbers: string[] } | null;
}

/**
 * The latest Registration Status and Vital Status, kept apart, each with when it took
 * effect. The reason for a Registration Status is not given: it is free text and may hold
 * health details (Product Owner, 2026-12-15, #116).
 */
export interface PersonStatuses extends MaybeAlias {
  personId: string;
  registrationStatus: { status: RegistrationStatus; effectiveFrom: string };
  vitalStatus: { status: VitalStatus; effectiveFrom: string };
}

/** A Person's standing in the registry, as a Feature Module checks it before it acts. */
export interface PersonState extends MaybeAlias {
  personId: string;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

/** Which Person ID stands for the one asked about: that ID itself, unless it was merged away. */
export interface CanonicalPerson {
  personId: string;
  canonicalPersonId: string;
}

/**
 * Every Person ID that what a Module holds about a Person may be recorded under: the one that
 * stands and each alias that leads to it, for a fact keeps the ID it was recorded under.
 */
export interface RecordedPersonIds extends MaybeAlias {
  personId: string;
  recordedIds: string[];
}

/** The Dwellings one query is about, at most CONTRACT_LIMIT of them. */
export interface DwellingBatch {
  dwellingIds: readonly string[];
}

/** Which Dwelling ID stands for the one asked about: that ID itself, unless it was merged away. */
export interface StandingDwelling {
  dwellingId: string;
  standingDwellingId: string;
}

/** A subdistrict of master data, by its six-digit code and its name now. */
export interface SubdistrictName {
  code: string;
  name: string;
}

/** A subdistrict of the Geographic Scope with its villages, each by its code, number and name now. */
export interface SubdistrictArea extends SubdistrictName {
  villages: { code: string; villageNumber: number; name: string }[];
}

/** A Service Unit of master data, by its ID and its name now. */
export interface ServiceUnitName {
  serviceUnitId: string;
  name: string;
}

/** An open Data Quality Review item (#55): whose it is, its type, and since when. */
export interface OpenDataQualityItem {
  ownerModuleId: string;
  itemType: string;
  openedAt: string;
}

export interface PersonDataQualityItems extends MaybeAlias {
  personId: string;
  items: OpenDataQualityItem[];
}

/**
 * A Data Quality Review item a Module raises: of a type its manifest declares, whose
 * version and owner the registry fills in from there. Evidence names the Module's own
 * records by reference, never an identifier or a value. While `valuesKey`, the values
 * questioned as the Module writes them, is one already confirmed, nothing is raised.
 */
export type DataQualityItemToRaise = Omit<RaisedItem, 'ownerModuleId' | 'itemTypeVersion'>;

/**
 * What a command answers with: the statements for the Module's own change, so that they commit
 * with it or not at all, and which of the IDs it was given were aliases (#113). The statements
 * are about the IDs that stand.
 */
export interface RaisedStatements {
  statements: D1PreparedStatement[];
  aliases: GivenAlias[];
}

/** The minimum facts of a Person found during an event, their Dwelling by its ID or new (#114). */
export type PersonFound = Omit<RegisterInEmergency, 'dwelling' | 'registerAnyway'> & {
  dwelling: NewDwelling | { dwellingId: string | null };
};

/** What keeps a change from naming a Person whose Data Disposition starts as it is saved (#25). */
export interface ReferenceGuard {
  changes: D1PreparedStatement[];
  refusals: ExpectedRefusal[];
}

/** An Emergency Enrollment registration, as the Module whose event it is asks for it. */
export interface EmergencyRegistration {
  person: PersonFound;
  /** The Module's event, by a reference of its own the registry keeps and never reads. */
  temporaryReason: { eventReference: string };
  /** The villages of the event's area, when it has one: a Dwelling elsewhere is OUTSIDE_AREA. */
  withinVillages?: readonly string[];
  /** The `seen` of an earlier answer: whoever registers was shown those possible duplicates. */
  seen?: string;
  /**
   * The Module's own change about the new Person, such as their enrollment, saved with the
   * registration or not at all. A statement of it that matches nothing stops nothing: what
   * must hold, such as the event still being open, has to fail in the database.
   */
  alongside?: (personId: string) => ModuleChange;
}

/**
 * What an Emergency Enrollment registration comes to. When the Person may already be registered
 * nothing is saved: whoever registers is shown the Persons in reach, and of any others only the
 * units that hold them, and asks again with `seen` to go on (ADR-0006). `seen` names the same
 * people the same way each time, so a Module gives the browser a session-bound handle of it.
 */
export type EmergencyRegistrationResult =
  | { outcome: 'registered'; personId: string }
  | {
      outcome: 'possible_duplicate';
      personIds: string[];
      elsewhere: PrimaryResponsibleUnit[];
      seen: string;
    };

/** The end of a temporary reason the calling Module gave, when its event no longer stands. */
export interface TemporaryReasonEnd {
  personId: string;
  /** The reference the reason was given with. */
  eventReference: string;
  /** Why it ends, in words; never left empty. */
  reason: string;
  /** The Module's own change, saved with the ending or not at all, as at registration. */
  alongside?: ModuleChange;
}

/** A Module's request that a Person in reach belong to a Vulnerability Group (ADR-0002). */
export interface MembershipRequested {
  personId: string;
  vulnerabilityGroup: VulnerabilityGroup;
  /** The Module's own change, given what was decided, saved with it or not at all. */
  alongside?: (outcome: MembershipRequestOutcome) => ModuleChange;
}

/**
 * What a command refuses with, beside an authorization it lacks (#114). A refusal is recorded
 * and nothing is saved, the Module's own change included. It is thrown, and answered by its
 * code: as a RecordedRefusal, or as a ChangeRefusedError when the database found it at saving.
 *
 * - any: INVALID_CONTRACT_QUERY, where the Module may only read.
 * - one about a Person: PERSON_NOT_FOUND, out of reach as for one who never existed.
 * - newReferences, endTemporaryReason and requestMembership: DISPOSITION_STARTED.
 * - registerInEmergency: INVALID_CONTRACT_QUERY without an event; OUTSIDE_AREA; what the
 *   registry's own form refuses, such as SERVICE_UNIT_NOT_FOUND.
 * - endTemporaryReason: TEMPORARY_REASON_NOT_FOUND, also for another Module's; ALREADY_ENDED;
 *   REASON_REQUIRED.
 * - requestMembership: PERSON_DECEASED; PERSON_NOT_ACTIVE; CHANGED_MEANWHILE, to ask again.
 */
export interface RegistryContract {
  /** Subdistrict names: registry master data, which says nothing of any Person (#41). */
  subdistrictNames(context: AuthorizationContext): Promise<SubdistrictName[]>;
  /** Subdistricts with their villages, to choose an area from (#27): master data, as above. */
  subdistricts(context: AuthorizationContext): Promise<SubdistrictArea[]>;
  /** Service Unit names, to say which unit recorded something (#29): master data, as above. */
  serviceUnitNames(context: AuthorizationContext): Promise<ServiceUnitName[]>;
  /**
   * Service Unit exists (#97): whether master data holds this ID, as above. A Service Unit is
   * never deleted, so one that exists always will.
   */
  serviceUnitExists(context: AuthorizationContext, serviceUnitId: string): Promise<boolean>;
  /**
   * Person exists and is in an allowed state: the state of each Person in scope,
   * at most CONTRACT_LIMIT in one call. A Person outside the scope is left out,
   * as one who never existed is.
   */
  personStates(context: AuthorizationContext, query: PersonBatch): Promise<PersonState[]>;
  /**
   * What a Module puts first in every change that records something new about Persons in reach,
   * at most CONTRACT_LIMIT of them (#25): it fails that change, with its refusal, when the Data
   * Disposition of one of them starts meanwhile. Refuses at once when one has started.
   */
  newReferences(context: AuthorizationContext, query: PersonBatch): Promise<ReferenceGuard>;
  /**
   * Alias resolution (#113): the Canonical Person ID of each Person in scope, for a Module that
   * holds IDs recorded before a Person Merge.
   */
  canonicalPersons(context: AuthorizationContext, query: PersonBatch): Promise<CanonicalPerson[]>;
  /**
   * The other way round (#38): every Person ID that leads to each Person in scope, for a Module
   * that looks for what it holds about them.
   */
  recordedPersonIds(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<RecordedPersonIds[]>;
  /**
   * The same for Dwellings (#113): the one that stands for each, of those in reach through
   * someone in scope who lives there now.
   */
  standingDwellings(
    context: AuthorizationContext,
    query: DwellingBatch,
  ): Promise<StandingDwelling[]>;
  /** Person summary: who each Person in scope is. Batched, and scoped, as personStates is. */
  personSummaries(context: AuthorizationContext, query: PersonBatch): Promise<PersonSummary[]>;
  /** Dwelling and location: the Dwelling each Person in scope mainly lives in. */
  dwellings(context: AuthorizationContext, query: PersonBatch): Promise<PersonDwelling[]>;
  /** Dwelling position: where the Dwelling each Person in scope mainly lives in is (#28). */
  dwellingLocations(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonDwellingLocation[]>;
  /** Primary Responsible Unit: the unit carrying each Person's main Care Responsibility. */
  responsibleUnits(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonResponsibleUnit[]>;
  /** Medical Device Dependency of each Person in scope, and nothing else of them (#27). */
  medicalDeviceDependencies(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonDeviceDependency[]>;
  /** Medical Device Dependency entries of each Person in scope, ended ones too, to cite one (#44). */
  medicalDeviceEntries(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonDeviceEntries[]>;
  /** Memberships: the Vulnerability Memberships each Person in scope holds now, if any. */
  memberships(context: AuthorizationContext, query: PersonBatch): Promise<PersonMemberships[]>;
  /** Care Network contact: who to call about each Person in scope (#16). */
  careNetworkContact(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonCareNetworkContact[]>;
  /** Latest Vital Status and Registration Status of each Person in scope, and since when. */
  latestStatuses(context: AuthorizationContext, query: PersonBatch): Promise<PersonStatuses[]>;
  /** The open Data Quality Review items about each Person in scope or their Dwelling (#55). */
  openDataQualityItems(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonDataQualityItems[]>;
  /**
   * Raises items, at most CONTRACT_LIMIT in one call, each about a Person or a Dwelling in
   * reach (#55). A statement writes nothing while such an item is open, so it goes before the
   * statement an outbox event describes. Deciding the item is the office's.
   */
  raiseDataQualityItems(
    context: AuthorizationContext,
    items: readonly DataQualityItemToRaise[],
  ): Promise<RaisedStatements>;
  /**
   * Raises pairs of Persons in reach who may be the same individual, at most CONTRACT_LIMIT in
   * one call (#60), for the office to decide; nothing is merged. A pair still open, or already
   * marked as not the same Person, is not raised again. A pair that names one
   * individual twice, by two IDs or the same one, refuses the whole call.
   */
  raisePossibleDuplicates(
    context: AuthorizationContext,
    pairs: readonly RaisedPair[],
  ): Promise<RaisedStatements>;
  /**
   * Registers a Person found during the calling Module's event (#114; #1 story 91): the
   * minimum facts, with the event as a temporary reason for being in the registry. An ADL
   * Assessment, when there is one, begins the membership it places them in.
   */
  registerInEmergency(
    context: AuthorizationContext,
    registration: EmergencyRegistration,
  ): Promise<EmergencyRegistrationResult>;
  /**
   * Ends the temporary reason the calling Module gave a Person in reach (#114). The Person
   * stays Active; one no Vulnerability Membership and no other temporary reason explains goes
   * to Registration Review, for the office to decide.
   */
  endTemporaryReason(
    context: AuthorizationContext,
    end: TemporaryReasonEnd,
  ): Promise<{ underRegistrationReview: boolean; aliases: GivenAlias[] }>;
  /**
   * Requests a Vulnerability Membership for a Person in reach (ADR-0002, #114). The registry
   * records the request and decides it at once: granted when their Current Assessment places
   * them in the group, declined otherwise. A Module never writes a membership.
   */
  requestMembership(
    context: AuthorizationContext,
    request: MembershipRequested,
  ): Promise<{ outcome: MembershipRequestOutcome; aliases: GivenAlias[] }>;
  /**
   * Persons by area: one page of the Active, not Deceased Persons in scope whose
   * Primary Residence is in the villages, as the People list counts them.
   */
  personsByArea(
    context: AuthorizationContext,
    query: { villageCodes: readonly string[]; page: PageRequest },
  ): Promise<PersonIdPage>;
}

/** The registry's contract for a Module that declared `registry` among its dependencies. */
export const registryContractFrom = (contracts: PublicContracts) =>
  contracts.get(REGISTRY_CONTRACT) as RegistryContract;

/** The same, inside one of that Module's routes. */
export const registryContractOf = (c: Context<AppEnv>) =>
  registryContractFrom(c.var.publicContracts);

/** Who a Module reads a list for, and from where: one request's reach, and no further. */
export interface ListReader {
  db: D1Database;
  registry: RegistryContract;
  context: AuthorizationContext;
}

/** A batched answer by the Person ID it was asked by. */
export const byPerson = <T extends { personId: string }>(rows: readonly T[]) =>
  new Map(rows.map((row) => [row.personId, row]));

/** Where each of these Persons' Dwellings is, read a batch at a time. */
export async function locationsOf(
  { registry, context }: ListReader,
  members: readonly { personId: string }[],
): Promise<LocationsByPerson> {
  const locations = new Map<string, DwellingLocation>();
  for (const personIds of batchesOf(members.map(({ personId }) => personId))) {
    for (const row of await registry.dwellingLocations(context, { personIds })) {
      locations.set(row.personId, row.location);
    }
  }
  return locations;
}

/** A unit, or those nobody is responsible for, as a list of people is filtered by it. */
export const unitKeyOf = (unit: PrimaryResponsibleUnit): string =>
  unit.kind === 'unit' ? unit.serviceUnitId : 'unassigned';

const thai = new Intl.Collator('th');

/** Each unit by name in Thai alphabetical order, then those nobody is responsible for. */
export const byUnitName = (a: PrimaryResponsibleUnit, b: PrimaryResponsibleUnit): number =>
  a.kind === 'unit' && b.kind === 'unit'
    ? thai.compare(a.name, b.name)
    : Number(a.kind === 'unassigned') - Number(b.kind === 'unassigned');

/**
 * How a row shows a Person's Caregivers: Caregiver Not Recorded, No Caregiver, or recorded;
 * then how to reach the Primary Caregiver, if one is set, and never their name.
 */
export function caregiverContactOf({ caregiver, primaryCaregiver }: PersonCareNetworkContact) {
  if (caregiver.state !== 'recorded') return { state: caregiver.state };
  return {
    state: caregiver.state,
    primary: primaryCaregiver && {
      role: primaryCaregiver.role,
      contactNumbers: primaryCaregiver.contactNumbers,
    },
  };
}
