import { calendarDateOf, ceYearOf } from '@/lib/thai-date';
import type { DeviceFix } from './device-location';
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
  /** The position taken from this device at the house, if one was (#17). */
  deviceLocation: DeviceFix | null;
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
  deviceLocation: null,
  subdistrictCode: '',
  villageCode: '',
  adlScore: '',
  adlDate: NO_DATE,
  responsibleUnit: '',
};

/** The fields a problem can point to, with the one label the form and its error summary share. */
export const FIELD_LABEL = {
  fullName: 'ชื่อ-สกุล',
  sex: 'เพศ',
  birthPrecision: 'ข้อมูลวันเกิด',
  birthDate: 'วันเกิด',
  birthYear: 'ปีเกิด (พ.ศ.)',
  recordedAgeYears: 'อายุที่บันทึก (ปี)',
  recordedAgeAsOf: 'อายุนี้ ณ วันที่',
  recordedAgeSource: 'ผู้ให้ข้อมูลอายุ',
  noNumberReason: 'เหตุที่ยังไม่มีเลข',
  houseNumber: 'บ้านเลขที่',
  villageCode: 'หมู่บ้าน',
  adlScore: 'คะแนน ADL รวม',
  adlDate: 'วันที่ประเมิน',
  responsibleUnit: 'หน่วยบริการหลักที่รับผิดชอบ',
} as const satisfies Partial<Record<keyof Draft, string>>;

export type DraftField = keyof typeof FIELD_LABEL;

/** What stops one field from being saved: never entered, or entered but not a value. */
export interface Problem {
  field: DraftField;
  message: string;
}

const NOT_ENTERED = 'ยังไม่ได้กรอก';
const NOT_CHOSEN = 'ยังไม่ได้เลือก';

const isBlank = (draft: DateDraft) => !draft.day && !draft.month && !draft.year;

/** A date typed as day, month and Buddhist Era year: the calendar date, or what is wrong with it. */
function dateOf(draft: DateDraft): { date: string } | { problem: string } {
  if (isBlank(draft)) return { problem: NOT_ENTERED };
  if (!draft.day || !draft.month || !draft.year) return { problem: 'ยังกรอกไม่ครบทั้งวัน เดือน ปี' };
  const date = calendarDateOf(Number(draft.day), Number(draft.month), Number(draft.year));
  return date ? { date } : { problem: 'ไม่มีวันนี้ในปฏิทิน' };
}

/** A whole number typed into a field, or nothing. */
const wholeNumber = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : undefined);

/** The ADL total typed, when it is one (0–20). */
export function adlScoreOf(text: string) {
  const score = wholeNumber(text);
  return score !== undefined && score <= 20 ? score : undefined;
}

/**
 * The registration a draft makes, or what stops each field from being saved. The
 * server decides again; this keeps an incomplete or impossible form from being
 * sent and says which field to fix. `choosesUnit` is true for District Health
 * Office Staff, who name the unit.
 */
export function registrationOf(
  draft: Draft,
  choosesUnit: boolean,
): { registration: RegisterPerson } | { problems: Problem[] } {
  const problems: Problem[] = [];
  const problem = (field: DraftField, message: string) => {
    problems.push({ field, message });
    return undefined;
  };
  const dated = (field: DraftField, value: DateDraft) => {
    const result = dateOf(value);
    return 'date' in result ? result.date : problem(field, result.problem);
  };

  const fullName = draft.fullName.trim() || problem('fullName', NOT_ENTERED);
  const sex = draft.sex || problem('sex', NOT_CHOSEN);
  if (!draft.birthPrecision) problem('birthPrecision', NOT_CHOSEN);
  const birthDate =
    draft.birthPrecision === 'date' ? dated('birthDate', draft.birthDate) : undefined;
  let birthYear: number | undefined;
  if (draft.birthPrecision === 'year') {
    birthYear = wholeNumber(draft.birthYear);
    if (draft.birthYear.trim() === '') problem('birthYear', NOT_ENTERED);
    else if (birthYear === undefined || birthYear < 2400) {
      birthYear = problem('birthYear', 'ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491');
    }
  }
  const ageGiven =
    draft.recordedAgeYears !== '' || !isBlank(draft.recordedAgeAsOf) || draft.recordedAgeSource;
  let recordedAge: RegisterPerson['recordedAge'];
  if (ageGiven) {
    const years =
      wholeNumber(draft.recordedAgeYears) ??
      problem(
        'recordedAgeYears',
        draft.recordedAgeYears.trim() === '' ? NOT_ENTERED : 'ต้องเป็นตัวเลขจำนวนปี',
      );
    const asOf = dated('recordedAgeAsOf', draft.recordedAgeAsOf);
    const source = draft.recordedAgeSource || problem('recordedAgeSource', NOT_CHOSEN);
    if (years !== undefined && asOf && source) recordedAge = { years, asOf, source };
  }
  const noNumberReason = draft.noNumberReason || problem('noNumberReason', NOT_CHOSEN);
  const houseNumber = draft.houseNumber.trim() || problem('houseNumber', NOT_ENTERED);
  const villageCode = draft.villageCode || problem('villageCode', NOT_CHOSEN);
  const adlScore =
    adlScoreOf(draft.adlScore) ??
    problem('adlScore', draft.adlScore.trim() === '' ? NOT_ENTERED : 'ต้องเป็นตัวเลข 0–20');
  const carriedOutOn = dated('adlDate', draft.adlDate);
  if (choosesUnit && !draft.responsibleUnit) problem('responsibleUnit', NOT_CHOSEN);

  if (
    problems.length > 0 ||
    !fullName ||
    !sex ||
    !noNumberReason ||
    !houseNumber ||
    !villageCode ||
    adlScore === undefined ||
    !carriedOutOn
  ) {
    return { problems };
  }
  return {
    registration: {
      fullName,
      sex,
      dateOfBirth:
        draft.birthPrecision === 'date' && birthDate
          ? { precision: 'date', date: birthDate }
          : draft.birthPrecision === 'year' && birthYear !== undefined
            ? { precision: 'year', year: ceYearOf(birthYear) }
            : { precision: 'unknown' },
      ...(recordedAge ? { recordedAge } : {}),
      dwelling: {
        houseNumber,
        villageCode,
        ...(draft.deviceLocation && {
          location: { state: 'verified' as const, ...draft.deviceLocation },
        }),
      },
      nationalId: { answer: 'reason', reason: noNumberReason },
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
