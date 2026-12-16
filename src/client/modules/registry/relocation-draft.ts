import { dateOf, todayDraft, type DateDraft } from '@/lib/date-draft';
import { thaiDate } from '@/lib/thai-date';
import type { Relocation } from '@shared/schemas/person';
import {
  DWELLING_FIELD_LABEL,
  dwellingChoiceOf,
  EMPTY_DWELLING,
  type DwellingDraft,
} from './dwelling-draft';

/** The Relocation form as typed: the Dwelling moved to, and the day of the move. */
export interface RelocationDraft extends DwellingDraft {
  movedOn: DateDraft;
}

export const RELOCATION_FIELD_LABEL = {
  ...DWELLING_FIELD_LABEL,
  movedOn: 'วันที่ย้าย',
} as const;

export type RelocationField = keyof typeof RELOCATION_FIELD_LABEL;

export const emptyRelocation = (now: number): RelocationDraft => ({
  ...EMPTY_DWELLING,
  movedOn: todayDraft(now),
});

/**
 * The days a move may fall on: not after today, nor before the current Residence began, or
 * where a mistaken death ended it and nothing took its place (#21), before it ended.
 */
export interface MoveDays {
  today: string;
  residenceFrom: string | undefined;
  lastResidenceTo: string | undefined;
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
  } else if (effectiveDate && days.lastResidenceTo && effectiveDate < days.lastResidenceTo) {
    effectiveDate = problem('movedOn', `ต้องไม่ก่อนวันที่ที่อยู่เดิมสิ้นสุด (${thaiDate(days.lastResidenceTo)})`);
  }
  if (problems.length > 0 || !dwelling || !effectiveDate) return { problems };
  return { relocation: { dwelling, effectiveDate } };
}
