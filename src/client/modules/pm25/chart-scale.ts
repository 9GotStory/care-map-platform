import type { HistorySpan } from '@shared/schemas/air-quality';
import { instantOf, thaiCalendarDateAt, thaiDayMonth, thaiTimeAt } from '@/lib/thai-date';

export const HOUR_MS = 3_600_000;
const STEPS = [5, 10, 20, 25, 50, 100, 200, 250, 500];
const MOST_STEPS = 4;

/** The marks of the figure axis, from nought up to the first round one that holds every value. */
export function figureTicks(highest: number): number[] {
  const step = STEPS.find((each) => highest <= each * MOST_STEPS) ?? 1000;
  const count = Math.max(1, Math.ceil(highest / step));
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

const HOURS_BETWEEN_TICKS: Record<HistorySpan, number> = { '24h': 6, '7d': 24, '30d': 5 * 24 };

/** The marks of the time axis, set on the hours and days of Thailand. */
export function timeTicks(span: HistorySpan, from: number, to: number) {
  const step = HOURS_BETWEEN_TICKS[span] * HOUR_MS;
  const ticks: { at: number; label: string }[] = [];
  for (let at = Date.parse(instantOf(thaiCalendarDateAt(from), '00:00')); at <= to; at += step) {
    if (at < from) continue;
    const time = thaiTimeAt(at);
    ticks.push({ at, label: time === '00:00' ? thaiDayMonth(thaiCalendarDateAt(at)) : time });
  }
  return ticks;
}
