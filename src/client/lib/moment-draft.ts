import { dateOf, NOT_ENTERED, todayDraft, type DateDraft } from '@/lib/date-draft';
import { instantOf, thaiCalendarDateAt, thaiTimeAt } from '@/lib/thai-date';

/** When something happened, as typed: a day, and a time of it. */
export interface MomentDraft {
  on: DateDraft;
  time: string;
}
export type MomentPart = keyof MomentDraft;

export const momentNow = (now: number): MomentDraft => ({
  on: todayDraft(now),
  time: thaiTimeAt(now),
});

/**
 * A time as Thai staff write it, on the 24-hour clock: 20:30, 20.30, or 2030 from a number
 * pad. Typed rather than picked, because a browser's own time field follows its language
 * and may show AM and PM.
 */
function timeOf(text: string): string | undefined {
  const [, hour, minute] = /^(\d{1,2})[:.]?(\d{2})$/.exec(text.trim()) ?? [];
  if (hour === undefined || Number(hour) > 23 || Number(minute) > 59) return undefined;
  return `${hour.padStart(2, '0')}:${minute}`;
}

/** The moment a draft makes, never after now; or what is wrong with each part. */
export function momentOf(
  draft: MomentDraft,
  now: number,
): { instant: string } | { problems: { part: MomentPart; message: string }[] } {
  const problems: { part: MomentPart; message: string }[] = [];
  const day = dateOf(draft.on);
  if ('problem' in day) problems.push({ part: 'on', message: day.problem });
  const time = timeOf(draft.time);
  if (time === undefined) {
    const message = draft.time.trim() === '' ? NOT_ENTERED : 'กรอกเป็นเวลา 24 ชั่วโมง เช่น 20:30';
    problems.push({ part: 'time', message });
  }
  if ('problem' in day || time === undefined) return { problems };
  const instant = instantOf(day.date, time);
  if (Date.parse(instant) <= now) return { instant };
  // Today, only the time can be too late; on a later day, the date is.
  return {
    problems: [
      day.date > thaiCalendarDateAt(now)
        ? { part: 'on', message: 'ต้องไม่เลยวันนี้' }
        : { part: 'time', message: 'ต้องไม่เลยเวลานี้' },
    ],
  };
}
