import { dateOf, NOT_ENTERED, todayDraft, type DateDraft } from '@/lib/date-draft';
import { thaiDate } from '@/lib/thai-date';

/** A dated change of Registration Status as typed: from when, and why (ADR-0008). */
export interface StatusDraft {
  on: DateDraft;
  reason: string;
}

export type StatusField = keyof StatusDraft;

/** The day defaults to today (#1 story 111). */
export const emptyStatusDraft = (now: number): StatusDraft => ({ on: todayDraft(now), reason: '' });

/** The days a change may fall on: not after today, nor before something else ended. */
export interface StatusDays {
  today: string;
  /** The day, and what ended then, as the message names it. */
  notBefore?: { day: string; what: string } | undefined;
}

/** The change a draft makes, or what stops each field from being saved; the server decides again. */
export function statusChangeOf(
  draft: StatusDraft,
  { today, notBefore }: StatusDays,
): { on: string; reason: string } | { problems: { field: StatusField; message: string }[] } {
  const problems: { field: StatusField; message: string }[] = [];
  const day = dateOf(draft.on);
  if ('problem' in day) problems.push({ field: 'on', message: day.problem });
  else if (day.date > today) problems.push({ field: 'on', message: 'ต้องไม่เลยวันนี้' });
  else if (notBefore && day.date < notBefore.day) {
    problems.push({
      field: 'on',
      message: `ต้องไม่ก่อนวันที่${notBefore.what} (${thaiDate(notBefore.day)})`,
    });
  }
  const reason = draft.reason.trim();
  if (reason === '') problems.push({ field: 'reason', message: NOT_ENTERED });
  return 'date' in day && problems.length === 0 ? { on: day.date, reason } : { problems };
}
