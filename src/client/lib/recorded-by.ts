import { thaiCalendarDateAt, thaiDayMonth, thaiTimeAt } from './thai-date';

/** When a record took effect: the time, and the day too unless it was today. */
export function effectiveText(effectiveAt: string, now: number): string {
  const at = Date.parse(effectiveAt);
  const day = thaiCalendarDateAt(at);
  const time = thaiTimeAt(at);
  return day === thaiCalendarDateAt(now) ? time : `${thaiDayMonth(day)} ${time}`;
}
