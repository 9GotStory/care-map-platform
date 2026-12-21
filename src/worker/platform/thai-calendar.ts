/**
 * Calendar dates where every deployment works: Thailand (ADR-0032), UTC+7, no daylight saving.
 * Staff date what they record by the day; it is kept as an Effective Time (GLOSSARY).
 */

/** Today's calendar date where the deployment works: Thailand, UTC+7, no daylight saving. */
export function todayInThailand(now: number): string {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The calendar date in Thailand of a moment recorded as an ISO timestamp. */
export function thaiDateOf(instant: string): string {
  return todayInThailand(Date.parse(instant));
}

/** The calendar date this many days after another, or before it when negative. */
export function dateAfter(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The moment a calendar date begins in Thailand, as an ISO timestamp. */
export function startOfDay(date: string): string {
  return new Date(`${date}T00:00:00.000+07:00`).toISOString();
}

/** How many days have turned in Thailand since a recorded moment: 0 on the day itself. */
export function calendarDaysSince(instant: string, now: number): number {
  const days = Date.parse(todayInThailand(now)) - Date.parse(thaiDateOf(instant));
  return Math.max(0, Math.round(days / (24 * 60 * 60 * 1000)));
}

/**
 * When something happened on a calendar date in Thailand, as an Effective Time:
 * now when the date is today, else the start of that day (UTC+7), but never
 * before `notBefore`, so a fact that follows another never starts ahead of it.
 */
export function effectiveTimeOn(date: string, now: number, notBefore?: string): string {
  const time = date === todayInThailand(now) ? new Date(now).toISOString() : startOfDay(date);
  return notBefore !== undefined && time < notBefore ? notBefore : time;
}
