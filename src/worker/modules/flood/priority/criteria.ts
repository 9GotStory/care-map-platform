import type { PriorityGap, PriorityLevel } from '@shared/schemas/evacuation-priority';
import type { PlatformConfiguration } from '../../../platform/configuration';
import type { PersonSummary, PersonCareNetworkContact } from '../../registry/public-contract';
import { SYNTHETIC_PRIORITY_CRITERIA_1 } from './synthetic-priority-criteria';

/** What a priority is worked out from, as the registry gives it. */
export interface PriorityFacts {
  medicalDeviceDependency: PersonSummary['medicalDeviceDependency'];
  adl: PersonSummary['adl'];
  caregiver: PersonCareNetworkContact['caregiver'];
}

/** What a version reads: the inputs Spec #2 names (story 53). */
export type PriorityInput =
  'health' | 'dependency' | 'devices' | 'care_network' | 'flood_situation';

/**
 * Evacuation Priority criteria as a static, versioned declaration (Spec #2, Domain model):
 * changed by declaring another version, never on a screen. A provisional version is in force
 * as it is, and the list says that its order is provisional (story 54).
 */
export type PriorityCriteria = {
  version: string;
  /** Made up, for use with Synthetic Data only; never in force in production. */
  synthetic: boolean;
  inputs: readonly PriorityInput[];
  /** The levels it gives, most urgent first. */
  levels: readonly PriorityLevel[];
  /** The ordering rule: every level, and where a priority it cannot work out sits among them. */
  order: readonly (PriorityLevel | 'not_calculable')[];
  /** The criteria in words, for staff. */
  statement: string;
  /** The level these facts give, or why there is none. Pure (ADR-0012). */
  calculate(
    facts: PriorityFacts,
  ):
    | { state: 'calculated'; level: PriorityLevel }
    | { state: 'not_calculable'; reasons: PriorityGap[] };
} & (
  | { approval: 'provisional' }
  | {
      approval: 'approved';
      approverRole: 'health_officer';
      /** The day it was approved. */ approvedOn: string;
    }
);

/** The criteria the Flood Module is deployed with: only made-up ones, until OI-25 is settled. */
export const DECLARED_PRIORITY_CRITERIA: readonly PriorityCriteria[] = [
  SYNTHETIC_PRIORITY_CRITERIA_1,
];

/**
 * The version in force here: the last one declared, leaving out the synthetic ones unless this
 * deployment works under them. Without one, every priority is not calculable (Spec #2).
 */
export const priorityCriteriaInForce = (
  versions: readonly PriorityCriteria[],
  { syntheticCriteria }: Pick<PlatformConfiguration, 'syntheticCriteria'>,
): PriorityCriteria | undefined =>
  versions.findLast(({ synthetic }) => syntheticCriteria || !synthetic);

/** What a list says of the criteria it is ordered by: provisional until approved (story 54). */
export const criteriaStatementOf = (criteria: PriorityCriteria | undefined) =>
  criteria === undefined
    ? null
    : {
        version: criteria.version,
        // What it reads, so that staff can tell why a priority waits for a fact (story 53).
        inputs: criteria.inputs,
        statement: criteria.statement,
        ...(criteria.approval === 'approved'
          ? { approval: criteria.approval, approvedOn: criteria.approvedOn }
          : { approval: criteria.approval }),
      };
