import type { Context } from 'hono';
import type { DependencyLevel, VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { LocationState, RegistrationStatus, VitalStatus } from '@shared/schemas/person';
import type { AuthorizationContext } from '../../platform/authorization/authorization';
import type { Age } from './people/person-age';
import type { AppEnv } from '../../platform/http/app-env';

/**
 * The registry's Public Contract for Feature Modules (ADR-0013, #24): the only
 * part of the registry another Module may import. Every call carries the
 * AuthorizationContext the central service issued for the request, and the
 * registry applies its Organization Scope inside each query. Persons are named
 * by Person ID here; a Module's own routes give the browser handles instead.
 */

export const REGISTRY_CONTRACT = REGISTRY_MODULE.moduleId;

/** The most Persons one page or one batch holds. */
export const CONTRACT_LIMIT = 100;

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
 * Who a Person is, as a Feature Module shows them: what the registry already
 * holds (Product Owner, 2026-12-14). Devices and Care Network contacts join it
 * once #16 records them.
 */
export interface PersonSummary {
  personId: string;
  fullName: string;
  /** As of today, and what it rests on; null when neither a birth date nor an age is known. */
  age: Age | null;
  /** The village of the Primary Residence. */
  village: { code: string; villageNumber: number; name: string };
  /** From the Current Assessment; provisional while its criteria are (OI-24). */
  dependencyLevel: { level: DependencyLevel; provisional: boolean } | null;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

/** The Dwelling of a Person's Primary Residence: its address, and whether its location is known. */
export interface PersonDwelling {
  personId: string;
  dwellingId: string;
  houseNumber: string;
  villageCode: string;
  villageNumber: number;
  villageName: string;
  subdistrictCode: string;
  subdistrictName: string;
  locationState: LocationState;
  /**
   * Where the Dwelling is (WGS 84 degrees), or null when it has no location; a
   * verified location carries the accuracy the device reported, in metres (#17).
   */
  position: { latitude: number; longitude: number; accuracyMeters: number | null } | null;
}

/** The Primary Responsible Unit, or Unassigned (ADR-0007). */
export type PrimaryResponsibleUnit =
  { kind: 'unit'; serviceUnitId: string; name: string } | { kind: 'unassigned' };

export interface PersonResponsibleUnit {
  personId: string;
  responsibleUnit: PrimaryResponsibleUnit;
}

/** A Vulnerability Membership a Person holds now, and the day it began. */
export interface CurrentMembership {
  vulnerabilityGroup: VulnerabilityGroup;
  since: string;
}

export interface PersonMemberships {
  personId: string;
  memberships: CurrentMembership[];
}

/** The latest Registration Status and Vital Status, kept apart, each with when it took effect. */
export interface PersonStatuses {
  personId: string;
  registrationStatus: { status: RegistrationStatus; reason: string | null; effectiveFrom: string };
  vitalStatus: { status: VitalStatus; effectiveFrom: string };
}

/** A Person's standing in the registry, as a Feature Module checks it before it acts. */
export interface PersonState {
  personId: string;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

export interface RegistryContract {
  /**
   * Person exists and is in an allowed state: the state of each Person in scope,
   * at most CONTRACT_LIMIT in one call. A Person outside the scope is left out,
   * as one who never existed is.
   */
  personStates(context: AuthorizationContext, query: PersonBatch): Promise<PersonState[]>;
  /** Person summary: who each Person in scope is. Batched, and scoped, as personStates is. */
  personSummaries(context: AuthorizationContext, query: PersonBatch): Promise<PersonSummary[]>;
  /** Dwelling and location: the Dwelling each Person in scope mainly lives in. */
  dwellings(context: AuthorizationContext, query: PersonBatch): Promise<PersonDwelling[]>;
  /** Primary Responsible Unit: the unit carrying each Person's main Care Responsibility. */
  responsibleUnits(
    context: AuthorizationContext,
    query: PersonBatch,
  ): Promise<PersonResponsibleUnit[]>;
  /** Memberships: the Vulnerability Memberships each Person in scope holds now, if any. */
  memberships(context: AuthorizationContext, query: PersonBatch): Promise<PersonMemberships[]>;
  /** Latest Vital Status and Registration Status of each Person in scope, and since when. */
  latestStatuses(context: AuthorizationContext, query: PersonBatch): Promise<PersonStatuses[]>;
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
export const registryContractOf = (c: Context<AppEnv>) =>
  c.var.publicContracts.get(REGISTRY_CONTRACT) as RegistryContract;
