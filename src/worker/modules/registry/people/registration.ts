import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import { MEMBERSHIP_STARTED, PERSON_REGISTERED } from '@shared/modules/registry';
import { subdistrictCodeOf } from '@shared/schemas/master-data';
import { fullNameOf } from '@shared/modules/person-name';
import type { RegisterPerson, ResponsibleUnit } from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { Refusal } from '../../../platform/http/refusal';
import {
  ChangeRefusedError,
  commitChange,
  type ModuleChange,
} from '../../../platform/transactions';
import { todayInThailand } from '../../../platform/thai-calendar';
import { checkForDuplicates } from '../duplicates/duplicate-detection';
import { REGISTERED_SINCE, type FoundPersonRow } from '../duplicates/found-person';
import { exists, SERVICE_UNIT_NOT_FOUND } from '../master-data/master-data-repository';
import type { RegistryWriter } from '../registry-writer';
import { possibleDuplicateStatement } from '../work-items/work-item-repository';
import {
  createdDwellingStatements,
  settleDwelling,
  type DwellingToSettle,
} from './dwelling-choice';
import { FUTURE_DATE } from './person-operation';
import { registrationStatements } from './person-repository';
import { temporaryReasonStatement, type TemporaryReason } from './temporary-reason-repository';

/** How often a registration looks again when others are registered as it is saved. */
const REGISTRATION_TRIES = 3;

const RESPONSIBLE_UNIT_REQUIRED: Refusal = {
  code: 'RESPONSIBLE_UNIT_REQUIRED',
  message: 'Choose the Primary Responsible Unit, or Unassigned',
  status: 422,
};

/** A Person is registered for a reason (brief decision 4): a membership, or a temporary one. */
export const NO_REGISTRY_REASON: Refusal = {
  code: 'NO_REGISTRY_REASON',
  message: 'Nothing given places the Person in the registry',
  status: 422,
};

/** The calling Module registers only whoever lives where its event is (#34). */
const OUTSIDE_AREA: Refusal = {
  code: 'OUTSIDE_AREA',
  message: 'The Dwelling is outside the area of the event',
  status: 409,
};

/**
 * Who becomes responsible for a new Person, or one who returns with no unit (ADR-0007; #22): a Service Unit Staff
 * member's own unit, or for District Health Office Staff the unit they choose or
 * Unassigned. The office itself is never the unit, so nothing is assumed.
 */
export function responsibleUnitFor(
  scope: OrganizationScope,
  requested: ResponsibleUnit | undefined,
): { serviceUnitId: string | null } | { refusal: Refusal } {
  if (scope.kind === 'geographic-scope') {
    if (!requested) return { refusal: RESPONSIBLE_UNIT_REQUIRED };
    return { serviceUnitId: requested.kind === 'unit' ? requested.serviceUnitId : null };
  }
  if (!requested) {
    const [only, ...others] = scope.serviceUnitIds;
    return only !== undefined && others.length === 0
      ? { serviceUnitId: only }
      : { refusal: RESPONSIBLE_UNIT_REQUIRED };
  }
  return requested.kind === 'unit' && scope.serviceUnitIds.includes(requested.serviceUnitId)
    ? { serviceUnitId: requested.serviceUnitId }
    : {
        refusal: {
          code: 'NOT_YOUR_UNIT',
          message: 'Service Unit Staff register Persons for their own unit only',
          status: 403,
        },
      };
}

/** The minimum a Person is registered with, their Dwelling by its ID or new, the ADL if assessed. */
export type PersonToRegister = Omit<RegisterPerson, 'adl' | 'dwelling' | 'registerAnyway'> & {
  adl?: RegisterPerson['adl'];
  dwelling: DwellingToSettle;
};

/** Whether anything the registration dates falls after today (GLOSSARY: Effective Time). */
function datesAfter(today: string, person: PersonToRegister): boolean {
  const { dateOfBirth, recordedAge, adl } = person;
  return (
    (dateOfBirth.precision === 'date' && dateOfBirth.date > today) ||
    (dateOfBirth.precision === 'year' && dateOfBirth.year > Number(today.slice(0, 4))) ||
    (recordedAge !== undefined && recordedAge.asOf > today) ||
    (adl !== undefined && adl.carriedOutOn > today)
  );
}

export interface RegistrationRequest {
  person: PersonToRegister;
  /** A Module's temporary reason, which stands where no membership does (#114). */
  temporaryReason?: TemporaryReason;
  /** The villages the Dwelling must be in, when the Module's event has an area. */
  withinVillages?: readonly string[];
  /** Whether whoever registers was already shown these possible duplicates, and goes on. */
  wereShown(matches: readonly FoundPersonRow[]): Promise<boolean>;
  /** What the Audit Log records it as. */
  action: AuditedAction;
  /** The calling Module's own change about the new Person, saved with the registration or not at all. */
  alongside?: (personId: string) => ModuleChange;
}

export type RegistrationResult =
  | { registered: string }
  | { refusal: Refusal }
  /** Nothing is saved: the one registering is shown them first (ADR-0006). */
  | { possibleDuplicates: FoundPersonRow[] };

/**
 * Register Person (#12), the one named operation behind the registration form and Emergency
 * Enrollment: the minimum facts, Duplicate Detection, and every row, event and audit entry in
 * one batch. A refusal is answered, never recorded here.
 */
export async function registerPerson(
  writer: RegistryWriter,
  { person, temporaryReason, withinVillages, wereShown, action, alongside }: RegistrationRequest,
): Promise<RegistrationResult> {
  const { db, organizationScope, outbox, audit } = writer;
  if (datesAfter(todayInThailand(writer.now()), person)) return { refusal: FUTURE_DATE };
  const unit = responsibleUnitFor(organizationScope, person.responsibleUnit);
  if ('refusal' in unit) return unit;
  const { serviceUnitId } = unit;
  if (serviceUnitId !== null && !(await exists(db, 'service-unit', serviceUnitId))) {
    return { refusal: SERVICE_UNIT_NOT_FOUND };
  }
  const level = person.adl && CURRENT_ADL_CRITERIA.levelOf(person.adl.totalScore);
  const vulnerabilityGroup = level === undefined || level === 'socially_active' ? null : level;
  if (vulnerabilityGroup === null && temporaryReason === undefined) {
    return { refusal: NO_REGISTRY_REASON };
  }
  const dwelling = await settleDwelling(writer, person.dwelling);
  if ('refusal' in dwelling) return dwelling;
  if (withinVillages && !withinVillages.includes(dwelling.villageCode)) {
    return { refusal: OUTSIDE_AREA };
  }
  const candidate = {
    fullName: fullNameOf(person),
    dateOfBirth: person.dateOfBirth,
    subdistrictCode: subdistrictCodeOf(dwelling.villageCode),
  };
  for (let tries = 1; ; tries += 1) {
    // Duplicate Detection only warns: the one registering decides, and nothing is merged (ADR-0006).
    const { matches, nobodyElse } = await checkForDuplicates(db, organizationScope, candidate);
    if (matches.length > 0 && !(await wereShown(matches))) return { possibleDuplicates: matches };
    const personId = writer.newId();
    const recorded = {
      at: new Date(writer.now()).toISOString(),
      by: writer.userId,
      source: 'registration',
    };
    try {
      await commitChange(db, {
        alongside: alongside?.(personId),
        changes: [
          nobodyElse,
          ...createdDwellingStatements(writer, dwelling, recorded),
          ...matches.map((match) =>
            possibleDuplicateStatement(db, {
              itemId: writer.newId(),
              person: { personId, sourceRecord: null },
              mayBe: { personId: match.personId, sourceRecord: null },
              origin: 'registration',
              opened: recorded,
            }),
          ),
          ...registrationStatements(db, {
            personId,
            dwellingId: dwelling.dwellingId,
            person,
            assessment: person.adl
              ? {
                  ...person.adl,
                  assessmentId: writer.newId(),
                  criteriaVersion: CURRENT_ADL_CRITERIA.version,
                }
              : null,
            vulnerabilityGroup,
            serviceUnitId,
            recorded,
          }),
          ...(temporaryReason
            ? [temporaryReasonStatement(db, personId, temporaryReason, recorded)]
            : []),
        ],
        events: [
          outbox.event({
            ...PERSON_REGISTERED,
            aggregateId: personId,
            aggregateVersion: 1,
            payload: {},
          }),
          // The registration's ADL Assessment begins its first membership (Spec #1, Domain Events).
          ...(vulnerabilityGroup
            ? [
                outbox.event({
                  ...MEMBERSHIP_STARTED,
                  aggregateId: personId,
                  aggregateVersion: 1,
                  payload: { vulnerabilityGroup },
                }),
              ]
            : []),
        ],
        audit,
        entry: { ...action, outcome: 'granted', targetReference: personId },
        refusals: [REGISTERED_SINCE],
      });
    } catch (error) {
      // Someone was registered meanwhile: look again, for they may be the same individual.
      if (
        error instanceof ChangeRefusedError &&
        error.code === REGISTERED_SINCE.code &&
        tries < REGISTRATION_TRIES
      ) {
        continue;
      }
      throw error;
    }
    return { registered: personId };
  }
}
