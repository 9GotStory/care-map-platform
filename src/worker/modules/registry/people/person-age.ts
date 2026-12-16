import type { DateOfBirth } from '@shared/schemas/person';

/**
 * A Person's age as the person page shows it, and what it rests on: a full
 * Date of Birth, a year of birth (so approximate), or a Recorded Age as it was
 * stated on its date, never aged forward into a Date of Birth (GLOSSARY).
 */
export type Age =
  { years: number; basis: 'date' | 'year' } | { years: number; basis: 'recorded'; asOf: string };

/** Today's calendar date where the deployment works: Thailand, UTC+7, no daylight saving. */
export function todayInThailand(now: number): string {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The calendar date in Thailand of a moment recorded as an ISO timestamp. */
export function thaiDateOf(instant: string): string {
  return todayInThailand(Date.parse(instant));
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
  const time =
    date === todayInThailand(now)
      ? new Date(now).toISOString()
      : new Date(`${date}T00:00:00.000+07:00`).toISOString();
  return notBefore !== undefined && time < notBefore ? notBefore : time;
}

export function ageOf(
  dateOfBirth: DateOfBirth,
  recordedAge: { years: number; asOf: string } | null,
  now: number,
): Age | null {
  const today = todayInThailand(now);
  const year = Number(today.slice(0, 4));
  if (dateOfBirth.precision === 'date') {
    const birthdayPassed = today.slice(5) >= dateOfBirth.date.slice(5);
    return {
      years: year - Number(dateOfBirth.date.slice(0, 4)) - (birthdayPassed ? 0 : 1),
      basis: 'date',
    };
  }
  if (dateOfBirth.precision === 'year') return { years: year - dateOfBirth.year, basis: 'year' };
  return recordedAge
    ? { years: recordedAge.years, basis: 'recorded', asOf: recordedAge.asOf }
    : null;
}

/** A Date of Birth as the repository holds it: a precision and the date or year as text. */
export function dateOfBirthFrom(
  precision: DateOfBirth['precision'],
  text: string | null,
): DateOfBirth {
  if (precision === 'date' && text) return { precision, date: text };
  if (precision === 'year' && text) return { precision, year: Number(text) };
  return { precision: 'unknown' };
}

/** The age a row's recorded facts give, as of now. */
export const ageFrom = (
  row: {
    birthDatePrecision: DateOfBirth['precision'];
    birthDate: string | null;
    recordedAgeYears: number | null;
    recordedAgeAsOf: string | null;
  },
  now: number,
) =>
  ageOf(
    dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
    row.recordedAgeYears === null || row.recordedAgeAsOf === null
      ? null
      : { years: row.recordedAgeYears, asOf: row.recordedAgeAsOf },
    now,
  );
