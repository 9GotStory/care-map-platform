import { calendarDateOf, ceYearOf } from '@/lib/thai-date';
import type {
  NoNationalIdReason,
  RecordedAgeSource,
  RegisterPerson,
  Sex,
} from '@shared/schemas/person';

/** A date as the form holds it: day, month (1–12) and Buddhist Era year, as typed. */
export interface DateDraft {
  day: string;
  month: string;
  year: string;
}

export const NO_DATE: DateDraft = { day: '', month: '', year: '' };

export type BirthPrecision = 'date' | 'year' | 'unknown';

/** The value of the responsible-unit choice that means Unassigned. */
export const UNASSIGNED = 'unassigned';

/** The registration form as typed, before it is a registration. */
export interface Draft {
  fullName: string;
  sex: Sex | '';
  birthPrecision: BirthPrecision | '';
  birthDate: DateDraft;
  birthYear: string;
  recordedAgeYears: string;
  recordedAgeAsOf: DateDraft;
  recordedAgeSource: RecordedAgeSource | '';
  noNumberReason: NoNationalIdReason | '';
  houseNumber: string;
  subdistrictCode: string;
  villageCode: string;
  adlScore: string;
  adlDate: DateDraft;
  responsibleUnit: string;
}

export const EMPTY_DRAFT: Draft = {
  fullName: '',
  sex: '',
  birthPrecision: '',
  birthDate: NO_DATE,
  birthYear: '',
  recordedAgeYears: '',
  recordedAgeAsOf: NO_DATE,
  recordedAgeSource: '',
  noNumberReason: '',
  houseNumber: '',
  subdistrictCode: '',
  villageCode: '',
  adlScore: '',
  adlDate: NO_DATE,
  responsibleUnit: '',
};

const dateOf = (draft: DateDraft) =>
  calendarDateOf(Number(draft.day), Number(draft.month), Number(draft.year));

const isBlank = (draft: DateDraft) => !draft.day && !draft.month && !draft.year;

/** A whole number typed into a field, or nothing. */
const wholeNumber = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : undefined);

/** The ADL total typed, when it is one (0–20). */
export function adlScoreOf(text: string) {
  const score = wholeNumber(text);
  return score !== undefined && score <= 20 ? score : undefined;
}

/**
 * The registration a draft makes, or the names of the fields still missing. The
 * server decides again; this only keeps an incomplete form from being sent.
 * `choosesUnit` is true for District Health Office Staff, who name the unit.
 */
export function registrationOf(
  draft: Draft,
  choosesUnit: boolean,
): { registration: RegisterPerson } | { missing: string[] } {
  const missing: string[] = [];
  const need = (label: string, value: unknown) => {
    if (value === undefined || value === '') missing.push(label);
  };
  need('ชื่อ-สกุล', draft.fullName.trim());
  need('เพศ', draft.sex);
  need('วันเกิด', draft.birthPrecision);
  const birthDate = draft.birthPrecision === 'date' ? dateOf(draft.birthDate) : undefined;
  if (draft.birthPrecision === 'date') need('วันเกิด (วัน เดือน ปี)', birthDate);
  const birthYear = wholeNumber(draft.birthYear);
  if (draft.birthPrecision === 'year') need('ปีเกิด (พ.ศ.)', birthYear);
  const ageGiven =
    draft.recordedAgeYears !== '' || !isBlank(draft.recordedAgeAsOf) || draft.recordedAgeSource;
  const ageYears = wholeNumber(draft.recordedAgeYears);
  const ageAsOf = dateOf(draft.recordedAgeAsOf);
  if (ageGiven) {
    need('อายุที่บันทึก (ปี)', ageYears);
    need('อายุนี้ ณ วันที่', ageAsOf);
    need('ผู้ให้ข้อมูลอายุ', draft.recordedAgeSource);
  }
  need('เหตุที่ยังไม่มีเลข', draft.noNumberReason);
  need('บ้านเลขที่', draft.houseNumber.trim());
  need('หมู่บ้าน', draft.villageCode);
  const adlScore = adlScoreOf(draft.adlScore);
  need('คะแนน ADL รวม (0–20)', adlScore);
  const carriedOutOn = dateOf(draft.adlDate);
  need('วันที่ประเมิน', carriedOutOn);
  if (choosesUnit) need('หน่วยบริการหลักที่รับผิดชอบ', draft.responsibleUnit);
  if (
    missing.length > 0 ||
    !draft.sex ||
    !draft.noNumberReason ||
    adlScore === undefined ||
    carriedOutOn === undefined
  ) {
    return { missing };
  }
  return {
    registration: {
      fullName: draft.fullName.trim(),
      sex: draft.sex,
      dateOfBirth:
        draft.birthPrecision === 'date' && birthDate
          ? { precision: 'date', date: birthDate }
          : draft.birthPrecision === 'year' && birthYear !== undefined
            ? { precision: 'year', year: ceYearOf(birthYear) }
            : { precision: 'unknown' },
      ...(ageGiven && ageYears !== undefined && ageAsOf && draft.recordedAgeSource
        ? { recordedAge: { years: ageYears, asOf: ageAsOf, source: draft.recordedAgeSource } }
        : {}),
      dwelling: { houseNumber: draft.houseNumber.trim(), villageCode: draft.villageCode },
      nationalId: { answer: 'reason', reason: draft.noNumberReason },
      adl: { totalScore: adlScore, carriedOutOn },
      ...(choosesUnit
        ? {
            responsibleUnit:
              draft.responsibleUnit === UNASSIGNED
                ? { kind: 'unassigned' as const }
                : { kind: 'unit' as const, serviceUnitId: draft.responsibleUnit },
          }
        : {}),
    },
  };
}
