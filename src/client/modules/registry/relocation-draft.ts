import { beYearOf, thaiCalendarDateAt, thaiDate } from '@/lib/thai-date';
import type { Relocation } from '@shared/schemas/person';
import {
  DWELLING_FIELD_LABEL,
  dwellingChoiceOf,
  EMPTY_DWELLING,
  type DwellingDraft,
} from './dwelling-draft';
import { dateOf, type DateDraft } from './registration-draft';

/** The Relocation form as typed: the Dwelling moved to, and the day of the move. */
export interface RelocationDraft extends DwellingDraft {
  movedOn: DateDraft;
}

export const RELOCATION_FIELD_LABEL = {
  ...DWELLING_FIELD_LABEL,
  movedOn: 'วันที่ย้าย',
} as const;

export type RelocationField = keyof typeof RELOCATION_FIELD_LABEL;

/** Today in Thailand as the form holds a date: the Effective Time defaults to the moment of entry. */
export function todayDraft(now: number): DateDraft {
  const [year, month, day] = thaiCalendarDateAt(now).split('-').map(Number);
  return { day: String(day), month: String(month), year: String(beYearOf(year ?? 0)) };
}

export const emptyRelocation = (now: number): RelocationDraft => ({
  ...EMPTY_DWELLING,
  movedOn: todayDraft(now),
});

/** The days a move may fall on: not after today, nor before the current Residence began. */
export interface MoveDays {
  today: string;
  residenceFrom: string | undefined;
}

/** The Relocation a draft makes, or what stops each field from being saved; the server decides again. */
export function relocationOf(
  draft: RelocationDraft,
  days: MoveDays,
): { relocation: Relocation } | { problems: { field: RelocationField; message: string }[] } {
  const problems: { field: RelocationField; message: string }[] = [];
  const problem = (field: RelocationField, message: string) => {
    problems.push({ field, message });
    return undefined;
  };
  const dwelling = dwellingChoiceOf(draft, problem);
  const moved = dateOf(draft.movedOn);
  let effectiveDate = 'date' in moved ? moved.date : problem('movedOn', moved.problem);
  if (effectiveDate && effectiveDate > days.today) {
    effectiveDate = problem('movedOn', 'ต้องไม่เลยวันนี้');
  } else if (effectiveDate && days.residenceFrom && effectiveDate < days.residenceFrom) {
    effectiveDate = problem(
      'movedOn',
      `ต้องไม่ก่อนวันที่เริ่มอยู่บ้านปัจจุบัน (${thaiDate(days.residenceFrom)})`,
    );
  }
  if (problems.length > 0 || !dwelling || !effectiveDate) return { problems };
  return { relocation: { dwelling, effectiveDate } };
}
