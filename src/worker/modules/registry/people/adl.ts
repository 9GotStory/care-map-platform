import {
  ADL_CRITERIA_BY_VERSION,
  VULNERABILITY_GROUPS,
  type DependencyLevel,
  type VulnerabilityGroup,
} from '@shared/modules/adl-criteria';
import { thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';

/**
 * The ADL rules of the registry (ADR-0005; #15): the three states an ADL can be in,
 * and the Bed-bound and Home-bound memberships that follow the Current Assessment.
 */

/** An assessment as the Dependency Level is worked out from it. */
export interface ScoredAssessment {
  totalScore: number;
  criteriaVersion: string;
  carriedOutOn: string;
}

/**
 * Not Assessed, Assessment Unknown, or a confirmed result: three states, never
 * folded into each other (GLOSSARY). A Current Assessment whose criteria version
 * the registry does not know has no result it can work out, so it is unknown.
 */
export type AdlState =
  | { state: 'not_assessed' }
  | { state: 'unknown' }
  | {
      state: 'assessed';
      level: DependencyLevel;
      totalScore: number;
      carriedOutOn: string;
      provisional: boolean;
      criteriaVersion: string;
    };

export function adlStateOf(current: ScoredAssessment | null): AdlState {
  if (current === null) return { state: 'not_assessed' };
  const criteria = ADL_CRITERIA_BY_VERSION[current.criteriaVersion];
  if (criteria === undefined) return { state: 'unknown' };
  return {
    state: 'assessed',
    level: criteria.levelOf(current.totalScore),
    totalScore: current.totalScore,
    carriedOutOn: current.carriedOutOn,
    provisional: criteria.provisional,
    criteriaVersion: criteria.version,
  };
}

/** The same from a row that has the Current Assessment beside other facts, empty when there is none. */
export const adlStateFrom = (row: {
  [K in keyof ScoredAssessment]: ScoredAssessment[K] | null;
}) => {
  const { totalScore, criteriaVersion, carriedOutOn } = row;
  return adlStateOf(
    totalScore === null || criteriaVersion === null || carriedOutOn === null
      ? null
      : { totalScore, criteriaVersion, carriedOutOn },
  );
};

/** One version of a Vulnerability Membership, as recorded. */
export interface MembershipVersion {
  vulnerabilityGroup: VulnerabilityGroup;
  version: number;
  state: 'member' | 'ended';
  effectiveFrom: string;
}

/** A membership version to write: the group, its next version, and whether it begins or ends. */
export type MembershipChange = MembershipVersion;

/**
 * The membership versions that bring Bed-bound and Home-bound into line with the
 * Current Assessment's state: a group begins when the level places the Person in
 * it and ends when it no longer does, on `effectiveFrom` but never before the
 * group's last change. Nothing else ends: no Module Enrollment (ADR-0002).
 */
export function membershipChanges(
  versions: readonly MembershipVersion[],
  adl: AdlState,
  effectiveFrom: string,
): MembershipChange[] {
  const level = adl.state === 'assessed' ? adl.level : null;
  return VULNERABILITY_GROUPS.flatMap((group) => {
    const latest = versions
      .filter((version) => version.vulnerabilityGroup === group)
      .reduce<MembershipVersion | undefined>(
        (last, version) => (last === undefined || version.version > last.version ? version : last),
        undefined,
      );
    const isMember = latest?.state === 'member';
    if ((level === group) === isMember) return [];
    return [
      {
        vulnerabilityGroup: group,
        version: (latest?.version ?? 0) + 1,
        state: isMember ? 'ended' : 'member',
        effectiveFrom:
          latest !== undefined && latest.effectiveFrom > effectiveFrom
            ? latest.effectiveFrom
            : effectiveFrom,
      },
    ];
  });
}

/** Memberships in effect now, with the version that began each, and the ones that ended, with the version that ended each, newest first. */
export interface MembershipHistory<Version extends MembershipVersion> {
  current: { vulnerabilityGroup: VulnerabilityGroup; since: string; begunBy: Version }[];
  earlier: { vulnerabilityGroup: VulnerabilityGroup; from: string; to: string; endedBy: Version }[];
}

export function membershipHistoryOf<Version extends MembershipVersion>(
  versions: readonly Version[],
): MembershipHistory<Version> {
  const history: MembershipHistory<Version> = { current: [], earlier: [] };
  for (const group of VULNERABILITY_GROUPS) {
    let begunBy: Version | undefined;
    for (const version of versions
      .filter((v) => v.vulnerabilityGroup === group)
      .sort((a, b) => a.version - b.version)) {
      if (version.state === 'member') begunBy ??= version;
      else if (begunBy !== undefined) {
        history.earlier.push({
          vulnerabilityGroup: group,
          from: begunBy.effectiveFrom,
          to: version.effectiveFrom,
          endedBy: version,
        });
        begunBy = undefined;
      }
    }
    if (begunBy !== undefined) {
      history.current.push({
        vulnerabilityGroup: group,
        since: begunBy.effectiveFrom,
        begunBy,
      });
    }
  }
  history.earlier.sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from));
  return history;
}

/** Who is marking: their User ID and the roles they hold. */
export interface Marker {
  userId: string;
  roles: readonly { role: string }[];
}

/**
 * Who may mark an ADL Assessment recorded in error (#1 story 99): its recorder on
 * the day, in Thailand, that they recorded it, or District Health Office Staff.
 */
export function mayMarkInError(
  assessment: { recordedBy: string; recordedAt: string },
  marker: Marker,
  now: number,
): boolean {
  if (marker.roles.some(({ role }) => role === 'district_health_office_staff')) return true;
  return (
    assessment.recordedBy === marker.userId &&
    thaiDateOf(assessment.recordedAt) === todayInThailand(now)
  );
}
