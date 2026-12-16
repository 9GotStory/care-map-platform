import type { DeathConfirmation, DeathReport, DeathSource } from '@shared/schemas/death';
import { dateOf, todayDraft, type DateDraft } from '@/lib/date-draft';

/** The form as typed: whether the death is confirmed, when it was and where word of it came from. */
export interface DeathDraft {
  certainty: 'reported' | 'confirmed' | '';
  diedOn: DateDraft;
  source: DeathSource | '';
}

export const DEATH_FIELD_LABEL = {
  certainty: 'ยืนยันแล้วหรือยัง',
  diedOn: 'วันที่เสียชีวิต',
  source: 'ทราบจากแหล่งใด',
} as const;

export type DeathField = keyof typeof DEATH_FIELD_LABEL;

const NOT_CHOSEN = 'ยังไม่ได้เลือก';

/** The day defaults to today (#1 story 111). A death already reported is here only to be confirmed. */
export const emptyDeath = (now: number, reported: boolean): DeathDraft => ({
  certainty: reported ? 'confirmed' : '',
  diedOn: todayDraft(now),
  source: '',
});

export type CheckedDeath =
  | { report: DeathReport }
  | { confirmation: Omit<DeathConfirmation, 'seen'> }
  | { problems: { field: DeathField; message: string }[] };

/** What the draft records, or what stops each field from being saved; the server decides again. */
export function deathOf({ certainty, diedOn, source }: DeathDraft, today: string): CheckedDeath {
  if (certainty === '') return { problems: [{ field: 'certainty', message: NOT_CHOSEN }] };
  const problems: { field: DeathField; message: string }[] = [];
  const day = certainty === 'confirmed' ? dateOf(diedOn) : null;
  if (day && 'problem' in day) problems.push({ field: 'diedOn', message: day.problem });
  if (day && 'date' in day && day.date > today) {
    problems.push({ field: 'diedOn', message: 'ต้องไม่เลยวันนี้' });
  }
  if (source === '') return { problems: [...problems, { field: 'source', message: NOT_CHOSEN }] };
  if (problems.length > 0) return { problems };
  return day && 'date' in day
    ? { confirmation: { diedOn: day.date, source } }
    : { report: { source } };
}
