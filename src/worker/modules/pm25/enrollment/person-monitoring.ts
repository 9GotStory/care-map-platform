import type { Context } from 'hono';
import type { AppEnv } from '../../../platform/http/app-env';
import {
  registryContractOf,
  type MedicalDeviceEntry,
  type PersonState,
  type PrimaryResponsibleUnit,
} from '../../registry/public-contract';
import { inForce, type DeclaredCriteria, type EnrollmentCriteria } from '../criteria/criteria';
import { enrollmentsOf, type Enrollment } from './enrollment-repository';

/** Whether the Person can be enrolled now, and if not, the first thing that stands in the way. */
export type EnrollingStanding =
  | { open: true }
  | {
      open: false;
      because:
        | 'already_enrolled'
        | 'person_not_active'
        | 'person_deceased'
        | 'no_approved_criteria'
        | 'not_eligible';
    };

/** What enrolling a Person, ending it and showing it are worked out from. */
export interface PersonMonitoring {
  personId: string;
  /** How they stand in the registry now, which may end their enrollment before it is ended here. */
  state: Pick<PersonState, 'registrationStatus' | 'vitalStatus'>;
  responsibleUnit: PrimaryResponsibleUnit;
  criteriaInForce: EnrollmentCriteria | null;
  /** Every Medical Device Dependency entry the registry holds, ended ones too. */
  deviceEntries: readonly MedicalDeviceEntry[];
  /** Those in effect that the criteria in force accept: why the Person is eligible, if at all. */
  acceptedEntries: readonly MedicalDeviceEntry[];
  /** The enrollment the Person is under now, if any. */
  current: Enrollment | null;
  /** Those that ended, the latest first. */
  earlier: readonly Enrollment[];
  standing: EnrollingStanding;
}

function enrollingStanding(
  { registrationStatus, vitalStatus }: Omit<PersonState, 'personId'>,
  {
    current,
    criteriaInForce,
    acceptedEntries,
  }: Pick<PersonMonitoring, 'current' | 'criteriaInForce' | 'acceptedEntries'>,
): EnrollingStanding {
  const closed = (because: Extract<EnrollingStanding, { open: false }>['because']) => ({
    open: false as const,
    because,
  });
  if (current !== null) return closed('already_enrolled');
  if (registrationStatus !== 'active') return closed('person_not_active');
  if (vitalStatus === 'deceased') return closed('person_deceased');
  if (criteriaInForce === null) return closed('no_approved_criteria');
  if (acceptedEntries.length === 0) return closed('not_eligible');
  return { open: true };
}

/** The Person a handle names, if this reader reaches them, with all that monitoring them turns on. */
export async function personMonitoring(
  c: Context<AppEnv>,
  criteria: DeclaredCriteria,
  personId: string,
): Promise<PersonMonitoring | null> {
  const registry = registryContractOf(c);
  const batch = { personIds: [personId] };
  // Whoever is out of reach has no row here, and is never taken for Unassigned.
  const [[responsible], [state]] = await Promise.all([
    registry.responsibleUnits(c.var.authorization, batch),
    registry.personStates(c.var.authorization, batch),
  ]);
  if (!responsible || !state) return null;
  const [[devices], enrollments] = await Promise.all([
    registry.medicalDeviceEntries(c.var.authorization, batch),
    enrollmentsOf(c.env.DB, personId),
  ]);
  const deviceEntries = devices?.entries ?? [];
  const criteriaInForce = inForce(criteria.enrollment, c.var.configuration) ?? null;
  const acceptedEntries = deviceEntries.filter(
    ({ device, until }) => until === null && criteriaInForce?.acceptedDevices.includes(device),
  );
  const current = enrollments.find(({ ended }) => ended === null) ?? null;
  return {
    personId,
    state,
    responsibleUnit: responsible.responsibleUnit,
    criteriaInForce,
    deviceEntries,
    acceptedEntries,
    current,
    earlier: enrollments.filter(({ ended }) => ended !== null),
    standing: enrollingStanding(state, { current, criteriaInForce, acceptedEntries }),
  };
}
