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

/** Whether nothing of the date has been typed. */
export const isBlank = (draft: DateDraft) => !draft.day && !draft.month && !draft.year;

/** A date typed as day, month and Buddhist Era year: the calendar date, or what is wrong with it. */
export function dateOf(draft: DateDraft): { date: string } | { problem: string } {
  if (isBlank(draft)) return { problem: NOT_ENTERED };
  if (!draft.day || !draft.month || !draft.year) return { problem: 'ยังกรอกไม่ครบทั้งวัน เดือน ปี' };
  const date = calendarDateOf(Number(draft.day), Number(draft.month), Number(draft.year));
  return date ? { date } : { problem: 'ไม่มีวันนี้ในปฏิทิน' };
}

/** Today in Thailand as the form holds a date: the Effective Time defaults to the moment of entry. */
export function todayDraft(now: number): DateDraft {
  const [year, month, day] = thaiCalendarDateAt(now).split('-').map(Number);
  return { day: String(day), month: String(month), year: String(beYearOf(year ?? 0)) };
}
