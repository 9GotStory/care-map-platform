import type { ReadingNature } from '@shared/schemas/air-quality';
import type { StoredReading } from './reading-repository';
import { freshnessOf, MINUTE_MS } from './reading-state';

/** A reading, or a stretch of time in which no reading arrived. A gap holds no figure at all. */
export type HistoryEntry =
  | { kind: 'reading'; dataTime: string; value: number; nature: ReadingNature }
  | { kind: 'gap'; from: string; to: string };

/** The start of the source's update interval that a moment falls in. */
export function intervalStart(moment: number, updateIntervalMinutes: number): number {
  const intervalMs = updateIntervalMinutes * MINUTE_MS;
  return Math.floor(moment / intervalMs) * intervalMs;
}

const gap = (from: number, to: number): HistoryEntry => ({
  kind: 'gap',
  from: new Date(from).toISOString(),
  to: new Date(to).toISOString(),
});

/**
 * One averaging period's readings in order, with every update interval no reading is dated in
 * marked as missing; intervals that follow one another make one gap. After the last reading
 * nothing is missing until that reading is Stale: the next may only be late.
 */
export function withGaps(
  readings: readonly StoredReading[],
  {
    from,
    now,
    updateIntervalMinutes,
  }: { from: number; now: number; updateIntervalMinutes: number },
): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  let expected = from;
  for (const { dataTime, value, nature } of readings) {
    const start = intervalStart(Date.parse(dataTime), updateIntervalMinutes);
    if (start > expected) entries.push(gap(expected, start));
    entries.push({ kind: 'reading', dataTime, value, nature });
    expected = start + updateIntervalMinutes * MINUTE_MS;
  }
  const last = readings.at(-1);
  const awaited = last && freshnessOf(last.dataTime, updateIntervalMinutes, now) === 'current';
  const over = intervalStart(now, updateIntervalMinutes);
  if (!awaited && over > expected) entries.push(gap(expected, over));
  return entries;
}
