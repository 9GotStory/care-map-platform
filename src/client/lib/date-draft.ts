import { beYearOf, calendarDateOf, thaiCalendarDateAt } from './thai-date';

/** A date as the form holds it: day, month (1–12) and Buddhist Era year, as typed. */
export interface DateDraft {
  day: string;
  month: string;
  year: string;
}

export const NO_DATE: DateDraft = { day: '', month: '', year: '' };

/** What a form says of a field left blank. */
export const NOT_ENTERED = 'ยังไม่ได้กรอก';

/** What is wrong with a year that is not a Buddhist Era one. */
const NOT_A_YEAR = 'ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491';

/** The Buddhist Era year typed, when it can be one: before 2400 it is a Common Era year or a slip. */
export function beYearTyped(text: string) {
  const year = /^\d{4}$/.test(text.trim()) ? Number(text) : undefined;
  return year !== undefined && year >= 2400 ? year : undefined;
}

/** What is wrong with a year typed, if anything; one left blank is not wrong, only missing. */
export const yearProblemOf = (text: string) =>
  text.trim() === '' || beYearTyped(text) !== undefined ? undefined : NOT_A_YEAR;

/** Whether nothing of the date has been typed. */
export const isBlank = (draft: DateDraft) => !draft.day && !draft.month && !draft.year;

/** A date typed as day, month and Buddhist Era year: the calendar date, or what is wrong with it. */
export function dateOf(draft: DateDraft): { date: string } | { problem: string } {
  if (isBlank(draft)) return { problem: NOT_ENTERED };
  const wrongYear = yearProblemOf(draft.year);
  if (wrongYear) return { problem: wrongYear };
  if (!draft.day || !draft.month || !draft.year) return { problem: 'ยังกรอกไม่ครบทั้งวัน เดือน ปี' };
  const date = calendarDateOf(Number(draft.day), Number(draft.month), Number(draft.year));
  return date ? { date } : { problem: 'ไม่มีวันนี้ในปฏิทิน' };
}

/** Today in Thailand as the form holds a date: the Effective Time defaults to the moment of entry. */
export function todayDraft(now: number): DateDraft {
  const [year, month, day] = thaiCalendarDateAt(now).split('-').map(Number);
  return { day: String(day), month: String(month), year: String(beYearOf(year ?? 0)) };
}
