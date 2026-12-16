import type { PeopleSearch } from '@shared/schemas/person';
import { ceYearOf } from '@/lib/thai-date';
import { birthYearOf, NOT_A_BIRTH_YEAR, type Draft } from './registration-draft';

/** What to look for a Person by, as typed. */
export interface SearchDraft {
  name: string;
  birthYear: string;
  subdistrictCode: string;
  villageCode: string;
}

export type SearchField = 'name' | 'birthYear';

export const EMPTY_SEARCH: SearchDraft = {
  name: '',
  birthYear: '',
  subdistrictCode: '',
  villageCode: '',
};

/** The search a draft makes, or the one thing that stops it. */
export function searchOf(
  draft: SearchDraft,
): { query: PeopleSearch } | { problem: { field: SearchField; message: string } } {
  const name = draft.name.trim();
  const typedYear = draft.birthYear.trim();
  if (!name && !typedYear && !draft.villageCode) {
    return {
      problem: { field: 'name', message: 'กรอกชื่อ ปีเกิด หรือหมู่บ้านอย่างน้อยหนึ่งอย่าง' },
    };
  }
  const birthYear = birthYearOf(typedYear);
  if (typedYear && birthYear === undefined) {
    return { problem: { field: 'birthYear', message: NOT_A_BIRTH_YEAR } };
  }
  return {
    query: {
      ...(name && { name }),
      ...(birthYear !== undefined && { birthYear: ceYearOf(birthYear) }),
      ...(draft.villageCode && { village: draft.villageCode }),
    },
  };
}

/**
 * The registration form with what was looked for in it. A field changed since an earlier
 * search filled it keeps what was typed there.
 */
export function filledFrom(draft: Draft, searched: SearchDraft, earlier: SearchDraft): Draft {
  const year = draft.birthYear === earlier.birthYear;
  const place = draft.villageCode === earlier.villageCode;
  return {
    ...draft,
    ...(draft.fullName === earlier.name && { fullName: searched.name }),
    ...(year && { birthYear: searched.birthYear }),
    ...(year && searched.birthYear && !draft.birthPrecision && { birthPrecision: 'year' as const }),
    ...(place && {
      subdistrictCode: searched.subdistrictCode,
      villageCode: searched.villageCode,
      // A house belongs to its village: one chosen in another village is not this one.
      ...(searched.villageCode !== draft.villageCode && { dwellingHandle: '' }),
    }),
  };
}
