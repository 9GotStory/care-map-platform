import {
  beYearTyped,
  dateOf,
  isBlank,
  NO_DATE,
  NOT_ENTERED,
  yearProblemOf,
  type DateDraft,
} from '@/lib/date-draft';
import { ceYearOf } from '@/lib/thai-date';
import type {
  NameTitle,
  NoNationalIdReason,
  RecordedAgeSource,
  RegisterInEmergency,
  RegisterPerson,
  Sex,
} from '@shared/schemas/person';
import {
  DWELLING_FIELD_LABEL,
  dwellingChoiceOf,
  EMPTY_DWELLING,
  type DwellingDraft,
} from './dwelling-draft';
import { NAME_PART_LABEL } from './people-labels';

export type BirthPrecision = 'date' | 'year' | 'unknown';

/** Whether a Recorded Age is asked for: only when no full date of birth is known (#109). */
export const asksRecordedAge = ({ birthPrecision }: Draft) =>
  birthPrecision === 'year' || birthPrecision === 'unknown';

/** The value of the responsible-unit choice that means Unassigned. */
export const UNASSIGNED = 'unassigned';

/** The responsible unit a choice names. */
export const responsibleUnitOf = (
  chosen: string,
): NonNullable<RegisterPerson['responsibleUnit']> =>
  chosen === UNASSIGNED ? { kind: 'unassigned' } : { kind: 'unit', serviceUnitId: chosen };

/** The registration form as typed, before it is a registration. */
export interface Draft extends DwellingDraft {
  nameTitle: NameTitle | '';
  givenName: string;
  familyName: string;
  sex: Sex | '';
  birthPrecision: BirthPrecision | '';
  birthDate: DateDraft;
  birthYear: string;
  recordedAgeYears: string;
  recordedAgeAsOf: DateDraft;
  recordedAgeSource: RecordedAgeSource | '';
  noNumberReason: NoNationalIdReason | '';
  adlScore: string;
  adlDate: DateDraft;
  responsibleUnit: string;
}

const EMPTY_DRAFT: Draft = {
  ...EMPTY_DWELLING,
  nameTitle: '',
  givenName: '',
  familyName: '',
  sex: '',
  birthPrecision: '',
  birthDate: NO_DATE,
  birthYear: '',
  recordedAgeYears: '',
  recordedAgeAsOf: NO_DATE,
  recordedAgeSource: '',
  noNumberReason: '',
  adlScore: '',
  adlDate: NO_DATE,
  responsibleUnit: '',
};

/** The form as it begins, before anything is typed or chosen. */
export const draftOf = ({ startsWith }: RegistrationKind<unknown>): Draft => ({
  ...EMPTY_DRAFT,
  ...startsWith,
});

/** Whether anything typed or chosen would be lost with the form: more than it began with (#108). */
export const isChanged = (draft: Draft, kind: RegistrationKind<unknown>) =>
  JSON.stringify(draft) !== JSON.stringify(draftOf(kind));

/** The fields a problem can point to, with the one label the form and its error summary share. */
export const FIELD_LABEL = {
  ...NAME_PART_LABEL,
  sex: 'เพศ',
  birthPrecision: 'ข้อมูลวันเกิด',
  birthDate: 'วันเกิด',
  birthYear: 'ปีเกิด (พ.ศ.)',
  recordedAgeYears: 'อายุที่บันทึก (ปี)',
  recordedAgeAsOf: 'อายุนี้ ณ วันที่',
  recordedAgeSource: 'ผู้ให้ข้อมูลอายุ',
  noNumberReason: 'เหตุที่ยังไม่มีเลข',
  ...DWELLING_FIELD_LABEL,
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

export const NOT_CHOSEN = 'ยังไม่ได้เลือก';

/** A whole number typed into a field, or nothing. */
const wholeNumber = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : undefined);

/** The ADL total typed, when it is one (0–20). */
export function adlScoreOf(text: string) {
  const score = wholeNumber(text);
  return score !== undefined && score <= 20 ? score : undefined;
}

/** What checking a draft gives: a registration to send, or what stops each field. */
export type Checked<Registration> = { registration: Registration } | { problems: Problem[] };

/** What is registered: what its form begins with and asks for, and how it is checked. */
export interface RegistrationKind<Registration> {
  startsWith: Partial<Draft>;
  /** False where something else is the reason to be in the registry, and the assessment waits. */
  asksAdl: boolean;
  /**
   * The registration a draft makes, or what stops each field from being saved. The server
   * decides again; this keeps an incomplete or impossible form from being sent and says which
   * field to fix. `choosesUnit` is true for whoever names the responsible unit.
   */
  check: (draft: Draft, choosesUnit: boolean) => Checked<Registration>;
}

interface Checking {
  /** Says what stops a field, and answers undefined. */
  problem: (field: DraftField, message: string) => undefined;
  dated: (field: DraftField, value: DateDraft) => string | undefined;
}

/** A Person in the registry for their ADL Assessment (#12). */
export const REGISTRATION: RegistrationKind<RegisterPerson> = {
  startsWith: {},
  asksAdl: true,
  check: (draft, choosesUnit) =>
    checked(draft, choosesUnit, ({ problem, dated }) => {
      const totalScore =
        adlScoreOf(draft.adlScore) ??
        problem('adlScore', draft.adlScore.trim() === '' ? NOT_ENTERED : 'ต้องเป็นตัวเลข 0–20');
      const carriedOutOn = dated('adlDate', draft.adlDate);
      return totalScore === undefined || !carriedOutOn
        ? undefined
        : { adl: { totalScore, carriedOutOn } };
    }),
};

/** Someone found during an event, which is the reason instead; no number is at hand then (#34). */
export const REGISTRATION_IN_EMERGENCY: RegistrationKind<RegisterInEmergency> = {
  startsWith: { noNumberReason: 'not_yet_known' },
  asksAdl: false,
  check: (draft, choosesUnit) => checked(draft, choosesUnit, () => ({})),
};

function checked<Reason extends object>(
  draft: Draft,
  choosesUnit: boolean,
  /** What gives a reason to be in the registry, as far as the form asks for it. */
  reasonOf: (checking: Checking) => Reason | undefined,
): Checked<Omit<RegisterInEmergency, 'adl'> & Reason> {
  const problems: Problem[] = [];
  const problem = (field: DraftField, message: string) => {
    problems.push({ field, message });
    return undefined;
  };
  const dated = (field: DraftField, value: DateDraft) => {
    const result = dateOf(value);
    return 'date' in result ? result.date : problem(field, result.problem);
  };

  // The one part asked for: a Name Title or family name not known is left out, and is no problem.
  const givenName = draft.givenName.trim() || problem('givenName', NOT_ENTERED);
  const familyName = draft.familyName.trim();
  const sex = draft.sex || problem('sex', NOT_CHOSEN);
  if (!draft.birthPrecision) problem('birthPrecision', NOT_CHOSEN);
  const birthDate =
    draft.birthPrecision === 'date' ? dated('birthDate', draft.birthDate) : undefined;
  let birthYear: number | undefined;
  if (draft.birthPrecision === 'year') {
    birthYear =
      beYearTyped(draft.birthYear) ??
      problem('birthYear', yearProblemOf(draft.birthYear) ?? NOT_ENTERED);
  }
  // One typed before a full date was chosen stays in the draft, unseen, and is not registered.
  const ageGiven =
    asksRecordedAge(draft) &&
    (draft.recordedAgeYears !== '' || !isBlank(draft.recordedAgeAsOf) || draft.recordedAgeSource);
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
  const dwelling = dwellingChoiceOf(draft, problem);
  const reason = reasonOf({ problem, dated });
  if (choosesUnit && !draft.responsibleUnit) problem('responsibleUnit', NOT_CHOSEN);

  if (problems.length > 0 || !givenName || !sex || !noNumberReason || !dwelling || !reason) {
    return { problems };
  }
  return {
    registration: {
      ...(draft.nameTitle && { nameTitle: draft.nameTitle }),
      givenName,
      ...(familyName && { familyName }),
      sex,
      dateOfBirth:
        draft.birthPrecision === 'date' && birthDate
          ? { precision: 'date', date: birthDate }
          : draft.birthPrecision === 'year' && birthYear !== undefined
            ? { precision: 'year', year: ceYearOf(birthYear) }
            : { precision: 'unknown' },
      ...(recordedAge ? { recordedAge } : {}),
      dwelling,
      nationalId: { answer: 'reason', reason: noNumberReason },
      ...reason,
      ...(choosesUnit
        ? {
            responsibleUnit: responsibleUnitOf(draft.responsibleUnit),
          }
        : {}),
    },
  };
}
