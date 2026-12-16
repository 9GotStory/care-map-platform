import type { DateOfBirth } from '@shared/schemas/person';
import { todayInThailand } from '../../../platform/thai-calendar';

/**
 * A Person's age as the person page shows it, and what it rests on: a full
 * Date of Birth, a year of birth (so approximate), or a Recorded Age as it was
 * stated on its date, never aged forward into a Date of Birth (GLOSSARY).
 */
export type Age =
  { years: number; basis: 'date' | 'year' } | { years: number; basis: 'recorded'; asOf: string };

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
