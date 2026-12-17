/**
 * Assessment Criteria for the ADL total score (ADR-0005). No criteria are approved
 * yet (OI-24): this provisional version uses the common bands of the 0–20 total
 * and every level worked out under it is returned as provisional. Shared, so the
 * registration form shows the same result the registry will record (#12).
 */
export type DependencyLevel = 'bed_bound' | 'home_bound' | 'socially_active';

/** The Vulnerability Groups the registry keeps (OI-27): the Dependency Levels that place a Person in one. */
export type VulnerabilityGroup = Exclude<DependencyLevel, 'socially_active'>;

/** Every Vulnerability Group an ADL Assessment can place a Person in, or take them out of. */
export const VULNERABILITY_GROUPS: readonly VulnerabilityGroup[] = ['bed_bound', 'home_bound'];

/** The highest ADL total score; the lowest is nought. */
export const ADL_MAX_SCORE = 20;

export interface AssessmentCriteria {
  version: string;
  provisional: boolean;
  levelOf(totalScore: number): DependencyLevel;
}

export const ADL_PROVISIONAL_1: AssessmentCriteria = {
  version: 'adl-provisional-1',
  provisional: true,
  levelOf: (totalScore) =>
    totalScore <= 4 ? 'bed_bound' : totalScore <= 11 ? 'home_bound' : 'socially_active',
};

/** The criteria in force for new assessments. */
export const CURRENT_ADL_CRITERIA = ADL_PROVISIONAL_1;

/** The criteria versions a recorded assessment may name, by version. */
export const ADL_CRITERIA_BY_VERSION: Record<string, AssessmentCriteria> = {
  [ADL_PROVISIONAL_1.version]: ADL_PROVISIONAL_1,
};
