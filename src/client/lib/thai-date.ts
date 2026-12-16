/**
 * Dates as Thai staff read and write them (#12, PO 2026-12-13): day, Thai month,
 * and the Buddhist Era year. The API keeps Gregorian calendar dates (YYYY-MM-DD);
 * only the screen converts.
 */

export const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

/** The Buddhist Era runs 543 years ahead of the Gregorian calendar. */
const BUDDHIST_ERA_OFFSET = 543;

/** Thailand keeps UTC+7 all year, with no daylight saving. */
const THAILAND_OFFSET_MS = 7 * 60 * 60 * 1000;

export const ceYearOf = (buddhistEraYear: number) => buddhistEraYear - BUDDHIST_ERA_OFFSET;

/** The Buddhist Era year of a Common Era year. */
export const beYearOf = (commonEraYear: number) => commonEraYear + BUDDHIST_ERA_OFFSET;

/**
 * The calendar date for a day, a month (1–12) and a Buddhist Era year, or nothing
 * when they do not make a real date.
 */
export function calendarDateOf(day: number, month: number, buddhistEraYear: number) {
  const year = ceYearOf(buddhistEraYear);
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    Number.isInteger(day) &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  if (!real) return undefined;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A calendar date (YYYY-MM-DD) as "12 ธ.ค. 2569", its parts joined by no-break spaces so it never wraps. */
export function thaiDate(calendarDate: string): string {
  const [year, month, day] = calendarDate.split('-').map(Number);
  return [day, THAI_MONTHS_SHORT[(month ?? 1) - 1], (year ?? 0) + BUDDHIST_ERA_OFFSET].join(
    '\u00a0',
  );
}

/** A calendar date as "12 ธ.ค.", where the year goes without saying. */
export const thaiDayMonth = (calendarDate: string) =>
  thaiDate(calendarDate).split('\u00a0').slice(0, 2).join('\u00a0');

/** The calendar date (YYYY-MM-DD) in Thailand at a moment in milliseconds, such as now. */
export function thaiCalendarDateAt(moment: number): string {
  return new Date(moment + THAILAND_OFFSET_MS).toISOString().slice(0, 10);
}

/** The date in Thailand of a moment recorded as an ISO timestamp, as "13 ธ.ค. 2569". */
export function thaiDateOfInstant(instant: string): string {
  return thaiDate(thaiCalendarDateAt(Date.parse(instant)));
}

/** A moment recorded as an ISO timestamp, in Thailand, as "15 ธ.ค. 2569 14:00 น.". */
export function thaiDateTimeOfInstant(instant: string): string {
  return `${thaiDateOfInstant(instant)} ${thaiTimeAt(Date.parse(instant))}\u00a0น.`;
}

/** The time in Thailand at a moment in milliseconds, to the minute, as "08:10". */
export function thaiTimeAt(moment: number): string {
  return new Date(moment + THAILAND_OFFSET_MS).toISOString().slice(11, 16);
}

/** The moment, as an ISO timestamp, of a calendar date and a time ("08:10") in Thailand. */
export function instantOf(calendarDate: string, time: string): string {
  return new Date(Date.parse(`${calendarDate}T${time}:00.000Z`) - THAILAND_OFFSET_MS).toISOString();
}
