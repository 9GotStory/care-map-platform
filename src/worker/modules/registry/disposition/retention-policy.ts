import type { PolicyReference, RetentionTrigger } from '@shared/schemas/data-disposition';
import type { PlatformConfiguration } from '../../../platform/configuration';

/**
 * A Data Retention Policy for what the registry holds about a Person (ADR-0011): a static,
 * versioned declaration, changed by declaring another version and never on a screen.
 */
export interface DataRetentionPolicy extends PolicyReference {
  /** What the period is counted from. */
  trigger: RetentionTrigger;
  keepForDays: number;
  /** Anonymization waits for OI-12 to say what may be kept for statistics. */
  method: 'permanent_deletion';
  /** Who answers for it: the Product Owner for a synthetic version only (OI-12). */
  owner: 'legal_officer' | 'product_owner';
  /** Made up, for use with Synthetic Data only; never in force in production. */
  synthetic: boolean;
}

/** The policies this registry is deployed with: none, so nothing is ever due, until OI-12. */
export const DECLARED_RETENTION_POLICIES: readonly DataRetentionPolicy[] = [];

/**
 * The policies in force here: the last version declared of each, leaving out the synthetic
 * ones unless this deployment works under them.
 */
export const policiesInForce = (
  policies: readonly DataRetentionPolicy[],
  { syntheticCriteria }: Pick<PlatformConfiguration, 'syntheticCriteria'>,
): DataRetentionPolicy[] => {
  const usable = policies.filter(({ synthetic }) => syntheticCriteria || !synthetic);
  return [...new Map(usable.map((policy) => [policy.policyId, policy])).values()];
};
