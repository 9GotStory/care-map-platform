import type { MemberRow } from './care-network-repository';
import type { NoneFactRow, RecordedFact } from './fact-repository';
import type { Ending, PrimaryCaregiverRow } from './history-repository';
import { thaiDateOf } from '../../../platform/thai-calendar';
import type { RecordedRow } from './person-repository';

/**
 * Periods that are over, worked out from the versions that began and replaced them
 * (#20; 9GotStory/care-map#182): from when to when, and the record that ended each.
 */

export interface PastPeriod {
  from: string;
  to: string;
  endedBy: RecordedRow;
}

/** How an ended fact ended, as a record of its own; null while it is in effect. */
export const endingOf = (fact: Ending): RecordedFact | null =>
  fact.endedFrom === null || fact.endRecordedAt === null || fact.endRecordedBy === null
    ? null
    : {
        effectiveFrom: fact.endedFrom,
        recordedAt: fact.endRecordedAt,
        recordedBy: fact.endRecordedBy,
      };

const newestFirst = (a: PastPeriod, b: PastPeriod) =>
  b.to.localeCompare(a.to) || b.from.localeCompare(a.from);

/**
 * Who was Primary Caregiver before. A period ends when another was set primary or
 * when the Caregiver left, whichever took effect first. One that a later record
 * dates from before it began never took effect, so it is no period at all.
 */
export function pastPrimaryPeriods(
  versions: readonly PrimaryCaregiverRow[],
  members: readonly MemberRow[],
): (PastPeriod & { memberId: string })[] {
  return versions
    .flatMap((version, index) => {
      const member = members.find((m) => m.memberId === version.memberId);
      const ends: RecordedFact[] = versions.slice(index + 1);
      const left = member ? endingOf(member) : null;
      if (left) ends.push(left);
      const [end] = ends.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      // By day, as each is dated: one recorded today begins at this hour, one dated back at midnight.
      if (end === undefined || thaiDateOf(end.effectiveFrom) < thaiDateOf(version.effectiveFrom)) {
        return [];
      }
      return [
        {
          memberId: version.memberId,
          from: version.effectiveFrom,
          to: end.effectiveFrom,
          endedBy: end,
        },
      ];
    })
    .sort(newestFirst);
}

/** When "none" stood before: each time it was stated, until it was withdrawn. */
export function pastNonePeriods(versions: readonly NoneFactRow[]): PastPeriod[] {
  return versions
    .flatMap((version, index) => {
      const next = versions[index + 1];
      if (version.state !== 'none' || next === undefined) return [];
      return [{ from: version.effectiveFrom, to: next.effectiveFrom, endedBy: next }];
    })
    .sort(newestFirst);
}
