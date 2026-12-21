import { CRITERIA_KINDS, type CriteriaKind } from '@shared/modules/pm25';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import type { PlatformConfiguration } from '../../../platform/configuration';
import type { StoredReading } from '../air-quality/reading-repository';
import { SYNTHETIC_ENROLLMENT_CRITERIA_1 } from './synthetic-enrollment-criteria';
import { SYNTHETIC_EPISODE_RULES_1 } from './synthetic-episode-rules';

/**
 * Criteria as static, versioned declarations (ADR-0024, #43): changed by declaring another
 * version, never on a screen, and never by changing the registry's schema.
 */
export type CriteriaVersion = {
  version: string;
  /** Who approves it: the health officer, or the Product Owner for a synthetic version only (OI-26). */
  approverRole: 'health_officer' | 'product_owner';
  /** Made up, for use with Synthetic Data only; never in force in production. */
  synthetic: boolean;
} & (
  | { status: 'approved'; /** The day it was approved. */ approvedOn: string }
  | { status: 'draft'; approvedOn: null }
  | { status: 'withdrawn'; approvedOn: string }
);

/**
 * When an episode starts and ends. What the rules turn on (level, duration, averaging
 * period) is the health officer's to say (OI-26, OI-21), so a version states it in words
 * for staff and works it out in its own way.
 */
export type EpisodeRules = CriteriaVersion & {
  start: {
    statement: string;
    /** How far back the readings it judges go. */
    windowHours: number;
    /**
     * The readings of one subdistrict that meet the start rule, or none when it is not met.
     * They are given latest first, every averaging period among them.
     */
    triggeringReadings(readings: readonly StoredReading[]): readonly StoredReading[];
  };
  /** When closing is suggested. Worked out with closing itself (#51). */
  end: { statement: string };
  /** How long after a dismissal the system proposes nothing. */
  hoursBeforeProposingAgain: number;
};

/**
 * Whom the Module may follow one by one (GLOSSARY: Enrollment Criteria): a Person one of the
 * registry's facts gives a confirmed health reason for. A version names the facts it accepts,
 * so age or pregnancy alone is never one (BEH-043).
 */
export type EnrollmentCriteria = CriteriaVersion & {
  /** The criteria in words, for staff. */
  statement: string;
  /** Relying on any of these now is a confirmed health reason. */
  acceptedDevices: readonly MedicalDevice[];
};

/**
 * What the health officer advises on following people up, in words. It is shown as it is and
 * never turned into a due date or a warning (Spec #3 stories 35 and 36).
 */
export type FollowUpGuidance = CriteriaVersion & { text: string };

/**
 * What a follow-up asks of a Person's warning signs, and no more (GLOSSARY: Warning-sign
 * Screening). Each item is answered yes or no; none is a diagnosis. The items are the health
 * officer's (OI-26): none is declared for use until then, not even made-up ones.
 */
export type WarningSignScreening = CriteriaVersion & {
  items: readonly { code: string; label: string }[];
};

/** The kinds whose content the Module reads; the others declare only their versions so far. */
interface CriteriaContent {
  enrollment: EnrollmentCriteria;
  episode_rules: EpisodeRules;
  follow_up_guidance: FollowUpGuidance;
  warning_sign_screening: WarningSignScreening;
}

/** Every version of each kind. */
export type DeclaredCriteria = {
  readonly [Kind in CriteriaKind]: readonly (Kind extends keyof CriteriaContent
    ? CriteriaContent[Kind]
    : CriteriaVersion)[];
};

/** The criteria this Module is deployed with: only made-up ones, until OI-26 is settled. */
export const DECLARED_CRITERIA: DeclaredCriteria = {
  enrollment: [SYNTHETIC_ENROLLMENT_CRITERIA_1],
  episode_rules: [SYNTHETIC_EPISODE_RULES_1],
  level_bands: [],
  warning_sign_screening: [],
  follow_up_guidance: [],
  hazard_risk_assessment: [],
};

/**
 * The version of a kind in force here: the last one approved, leaving out the synthetic ones
 * unless this deployment works under them. Without one, what depends on the kind is off.
 */
export function inForce<Version extends CriteriaVersion>(
  versions: readonly Version[],
  { syntheticCriteria }: Pick<PlatformConfiguration, 'syntheticCriteria'>,
): Version | undefined {
  return versions.findLast(
    ({ status, synthetic }) => status === 'approved' && (syntheticCriteria || !synthetic),
  );
}

/** The version of each kind in force here, or null where none is approved. */
export const versionsInForce = (
  criteria: DeclaredCriteria,
  configuration: Pick<PlatformConfiguration, 'syntheticCriteria'>,
): Record<CriteriaKind, string | null> => {
  const versionOf = (kind: CriteriaKind) =>
    inForce<CriteriaVersion>(criteria[kind], configuration)?.version ?? null;
  return Object.fromEntries(CRITERIA_KINDS.map((kind) => [kind, versionOf(kind)])) as Record<
    CriteriaKind,
    string | null
  >;
};
