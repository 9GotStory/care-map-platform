import type { CurrentMembership, MedicalDeviceDependency } from '../../registry/public-contract';

/** What Flood Eligibility is judged from: never the Dwelling's assessment, which is a separate fact. */
export interface EligibilityFacts {
  memberships: readonly CurrentMembership[];
  medicalDeviceDependency: MedicalDeviceDependency;
}

/** The vulnerability and device part of the Enrollment Criteria (GLOSSARY: Flood Eligibility). */
export interface EnrollmentCriteria {
  version: string;
  isEligible(facts: EligibilityFacts): boolean;
}

/**
 * Synthetic, for use with Synthetic Data only, until the health officer supplies the
 * Enrollment Criteria (OI-25). As wide as they could be, so that they leave nobody out: any
 * Vulnerability Group, or any medical device relied on (Product Owner, 2026-12-15).
 */
export const CURRENT_ENROLLMENT_CRITERIA: EnrollmentCriteria = {
  version: 'flood-enrollment-synthetic-1',
  isEligible: ({ memberships, medicalDeviceDependency }) =>
    memberships.length > 0 || medicalDeviceDependency.state === 'recorded',
};
