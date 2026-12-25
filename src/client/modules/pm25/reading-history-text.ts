import { thaiCalendarDateAt, thaiDateTimeOfInstant, thaiTimeAt } from '@/lib/thai-date';
import { HOUR_MS } from './chart-scale';
import type { HistoryGap } from './reading-history-queries';

const hourFormat = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 1 });

/** How long the gaps are together, as "3 ชั่วโมง". */
export function gapLength(gaps: readonly HistoryGap[]): string {
  const length = gaps.reduce((sum, { from, to }) => sum + Date.parse(to) - Date.parse(from), 0);
  return `${hourFormat.format(length / HOUR_MS)}\u00a0ชั่วโมง`;
}

/** From when to when a gap runs, its date said once where it begins and ends on one day. */
export function gapTimes({ from, to }: HistoryGap): string {
  const end = Date.parse(to);
  const sameDay = thaiCalendarDateAt(Date.parse(from)) === thaiCalendarDateAt(end);
  const until = sameDay ? `${thaiTimeAt(end)}\u00a0น.` : thaiDateTimeOfInstant(to);
  return `${thaiDateTimeOfInstant(from)} – ${until}`;
}
