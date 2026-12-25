import { thaiCalendarDateAt, thaiDate } from '@/lib/thai-date';

/** What is wrong with a day before the one something began on, if it is. */
export const tooEarly = (date: string, instant: string | undefined, what: string) => {
  if (instant === undefined) return undefined;
  const first = thaiCalendarDateAt(Date.parse(instant));
  return date < first ? `ต้องไม่ก่อน ${thaiDate(first)} ซึ่งเป็น${what}` : undefined;
};

/** What every dated form of the section says and does alike. */
export const SHARED_FORM = {
  whenUnsure: 'ดูสถานะล่าสุดในส่วนนี้ก่อนบันทึกอีกครั้ง',
  // Held back offline, it would be sent later, unseen.
  networkMode: 'always',
  // The section says at its top what was saved.
  saidElsewhere: true,
} as const;
