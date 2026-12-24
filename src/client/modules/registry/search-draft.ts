import type { PeopleSearch } from '@shared/schemas/person';
import { titleTyped } from '@shared/modules/person-name';
import { beYearTyped, yearProblemOf } from '@/lib/date-draft';
import { ceYearOf } from '@/lib/thai-date';
import type { Draft } from './registration-draft';

/** What to look for a Person by, as typed. */
export interface SearchDraft {
  name: string;
  birthYear: string;
  subdistrictCode: string;
  villageCode: string;
}

export type SearchField = 'name' | 'birthYear' | 'villageCode';

export const EMPTY_SEARCH: SearchDraft = {
  name: '',
  birthYear: '',
  subdistrictCode: '',
  villageCode: '',
};

/** The search a draft makes and what it looks for, or the one thing that stops it. */
export function searchOf(
  draft: SearchDraft,
):
  | { searched: SearchDraft; query: PeopleSearch }
  | { problem: { field: SearchField; message: string } } {
  const name = draft.name.trim();
  const typedYear = draft.birthYear.trim();
  // Only a village can be looked in: a subdistrict alone would be left out without a word.
  if (draft.subdistrictCode && !draft.villageCode) {
    return {
      problem: {
        field: 'villageCode',
        message: 'เลือกหมู่บ้านด้วย หรือเปลี่ยนตำบลกลับเป็น “เลือกตำบล”',
      },
    };
  }
  if (!name && !typedYear && !draft.villageCode) {
    return {
      problem: { field: 'name', message: 'กรอกชื่อ ปีเกิด หรือหมู่บ้านอย่างน้อยหนึ่งอย่าง' },
    };
  }
  const wrongYear = yearProblemOf(typedYear);
  if (wrongYear) return { problem: { field: 'birthYear', message: wrongYear } };
  const birthYear = beYearTyped(typedYear);
  return {
    searched: { ...draft, name, birthYear: typedYear },
    query: {
      ...(name && { name }),
      ...(birthYear !== undefined && { birthYear: ceYearOf(birthYear) }),
      ...(draft.villageCode && { village: draft.villageCode }),
    },
  };
}

/** What has been looked for so far: a later search replaces only what it names. */
export function searchedSoFar(earlier: SearchDraft, later: SearchDraft): SearchDraft {
  return {
    name: later.name || earlier.name,
    birthYear: later.birthYear || earlier.birthYear,
    ...(later.villageCode
      ? { subdistrictCode: later.subdistrictCode, villageCode: later.villageCode }
      : { subdistrictCode: earlier.subdistrictCode, villageCode: earlier.villageCode }),
  };
}

/**
 * The name looked for in the form's parts, for whoever registers to check before it is saved
 * (Product Owner, 2026-12-24). A name that begins as a title does (นางนวล) is theirs to put right.
 */
function namePartsOf(typed: string): Pick<Draft, 'nameTitle' | 'givenName' | 'familyName'> {
  const { nameTitle = '', untitled } = titleTyped(typed);
  const [givenName = '', ...family] = untitled.split(/\s+/);
  return { nameTitle, givenName, familyName: family.join(' ') };
}

/**
 * The registration form with what was looked for in it. A field changed since `earlier`
 * filled it keeps what was typed there.
 */
export function filledFrom(draft: Draft, searched: SearchDraft, earlier: SearchDraft): Draft {
  const filled = namePartsOf(earlier.name);
  const nameUntouched =
    draft.nameTitle === filled.nameTitle &&
    draft.givenName === filled.givenName &&
    draft.familyName === filled.familyName;
  const yearUntouched = draft.birthYear === earlier.birthYear;
  const placeMoves =
    draft.subdistrictCode === earlier.subdistrictCode &&
    draft.villageCode === earlier.villageCode &&
    searched.villageCode !== earlier.villageCode;
  return {
    ...draft,
    ...(nameUntouched && namePartsOf(searched.name)),
    ...(yearUntouched && { birthYear: searched.birthYear }),
    ...(yearUntouched &&
      searched.birthYear &&
      !draft.birthPrecision && { birthPrecision: 'year' as const }),
    ...(placeMoves && {
      subdistrictCode: searched.subdistrictCode,
      villageCode: searched.villageCode,
      // A house belongs to its village: one chosen in another village is not this one.
      dwellingHandle: '',
    }),
  };
}
