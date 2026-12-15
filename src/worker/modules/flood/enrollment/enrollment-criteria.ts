import type { CurrentMembership, MedicalDeviceDependency } from '../../registry/public-contract';

/** What Flood Eligibility is judged from: never the Dwelling's assessment, which is a separate fact. */
export interface EligibilityFacts {
  memberships: readonly CurrentMembership[];
  medicalDeviceDependency: MedicalDeviceDependency;
}

/**
 * Whether these facts make a Person Flood-Eligible (GLOSSARY: Flood Eligibility). Synthetic,
 * for use with Synthetic Data only, until the health officer supplies the Enrollment Criteria
 * (OI-25). As wide as they could be, so that they leave nobody out: any Vulnerability Group,
 * or any medical device relied on (Product Owner, 2026-12-15).
 */
export const isFloodEligible = ({ memberships, medicalDeviceDependency }: EligibilityFacts) =>
  memberships.length > 0 || medicalDeviceDependency.state === 'recorded';
