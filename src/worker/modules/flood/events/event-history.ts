import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { correctionsOf, type Correction, type EventFacts } from './correction-repository';
import { areasOf } from './event-repository';

/** What a correction made of one fact; none when it left that fact as it was. */
const changeOf = ({ before, after }: Correction, fact: keyof EventFacts) =>
  before[fact] === after[fact] ? null : { before: before[fact], after: after[fact] };

/**
 * What an event was declared over and every change since, the latest first (Spec #2 story 10), and
 * how many corrections it has had. Told to every reader, as it says why their list changed; how
 * many people moved only to the district, since a unit may not see most of them (Product Owner,
 * 2026-12-25, #33).
 */
export async function historyOf(
  db: D1Database,
  eventId: string,
  { ofDistrict }: { ofDistrict: boolean },
) {
  const [areas, corrections] = await Promise.all([
    areasOf(db, eventId),
    correctionsOf(db, eventId),
  ]);
  const names = await displayNamesOf(
    db,
    [...areas, ...corrections].map(({ changedBy }) => changedBy),
  );
  const made = ({ changedAt, changedBy }: { changedAt: string; changedBy: string }) => ({
    changedAt,
    changedBy: names.get(changedBy) ?? null,
  });
  const history = [
    ...corrections.map((correction) => ({
      kind: 'correction' as const,
      name: changeOf(correction, 'name'),
      startedAt: changeOf(correction, 'startedAt'),
      reason: correction.reason,
      ...made(correction),
    })),
    ...areas.map((version) => ({
      kind: version.version === 1 ? ('declared' as const) : ('area' as const),
      area: version.area,
      moved: ofDistrict ? version.moved : null,
      ...made(version),
    })),
  ].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  return { history, correctionVersion: corrections.length };
}
