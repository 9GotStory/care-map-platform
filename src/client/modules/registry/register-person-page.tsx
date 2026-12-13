import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  controlClass,
  FailureAlert,
  linkClass,
  registryPrimaryButtonClass,
} from '@/components/shell/form-controls';
import { sessionQueryOptions } from '@/features/session/queries';
import { calendarDateOf, THAI_MONTHS } from '@/lib/thai-date';
import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import {
  NO_NATIONAL_ID_REASONS,
  RECORDED_AGE_SOURCES,
  SEXES,
  type NoNationalIdReason,
  type RecordedAgeSource,
  type RegisterPerson,
  type Sex,
} from '@shared/schemas/person';
import {
  DEPENDENCY_LEVEL_LABEL,
  NO_NATIONAL_ID_REASON_LABEL,
  RECORDED_AGE_SOURCE_LABEL,
  registrationFailureText,
  SEX_LABEL,
} from './people-labels';
import {
  PeopleRequestError,
  registerPerson,
  registrationOptionsQueryOptions,
  type RegistrationOptions,
} from './people-queries';

/** A date as the form holds it: day, month (1–12) and Buddhist Era year, as typed. */
interface DateDraft {
  day: string;
  month: string;
  year: string;
}

const NO_DATE: DateDraft = { day: '', month: '', year: '' };

type BirthPrecision = 'date' | 'year' | 'unknown';

const BIRTH_PRECISIONS: readonly { value: BirthPrecision; label: string }[] = [
  { value: 'date', label: 'วันเดือนปี' },
  { value: 'year', label: 'ปีเกิดเท่านั้น' },
  { value: 'unknown', label: 'ไม่ทราบ' },
];

const UNASSIGNED = 'unassigned';

interface Draft {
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

const EMPTY: Draft = {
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
function adlScoreOf(text: string) {
  const score = wholeNumber(text);
  return score !== undefined && score <= 20 ? score : undefined;
}

/**
 * The registration the draft makes, or the names of the fields still missing.
 * The server decides again; this only keeps an incomplete form from being sent.
 */
function registrationOf(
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
  if (choosesUnit) need('หน่วยรับผิดชอบ', draft.responsibleUnit);
  if (
    missing.length > 0 ||
    !draft.sex ||
    !draft.noNumberReason ||
    adlScore === undefined ||
    carriedOutOn === undefined
  ) {
    return { missing };
  }
  const year = birthYear === undefined ? undefined : birthYear - 543;
  return {
    registration: {
      fullName: draft.fullName.trim(),
      sex: draft.sex,
      dateOfBirth:
        draft.birthPrecision === 'date' && birthDate
          ? { precision: 'date', date: birthDate }
          : draft.birthPrecision === 'year' && year !== undefined
            ? { precision: 'year', year }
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

/**
 * Registering a Person (#12; brief decision 4): the minimum in one form of five
 * sections, saved once, since there are no drafts on the server. The rest of the
 * record is added from the new person page.
 */
export function RegisterPersonPage() {
  const session = useQuery(sessionQueryOptions);
  const options = useQuery(registrationOptionsQueryOptions);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [missing, setMissing] = useState<string[]>([]);
  const register = useMutation({
    mutationFn: registerPerson,
    onSuccess: ({ handle }) => navigate(`/person#${handle}`, { state: { registered: true } }),
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const roles = session.data?.kind === 'signed-in' ? session.data.roles : [];
  const choosesUnit = roles.some((role) => role.role === 'district_health_office_staff');
  const ownUnitId = roles.find((role) => role.role === 'service_unit_staff')?.serviceUnitId;
  const level =
    adlScoreOf(draft.adlScore) === undefined
      ? undefined
      : CURRENT_ADL_CRITERIA.levelOf(Number(draft.adlScore));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = registrationOf(draft, choosesUnit);
    if ('missing' in result) {
      setMissing(result.missing);
      return;
    }
    setMissing([]);
    if (level === 'socially_active') return;
    register.mutate(result.registration);
  };
  /** The server's code for a refused or failed save; any other failure says only that it failed. */
  const failureCode =
    register.error instanceof PeopleRequestError ? register.error.code : undefined;

  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to="/people" className={`${linkClass} text-sm`}>
          ‹ คนในความดูแล
        </Link>
        <h1 className="text-xl leading-snug font-bold tracking-[-0.01em] sm:text-2xl">
          ลงทะเบียนคนใหม่
        </h1>
        <p className="text-sm text-mute">กรอกข้อมูลขั้นต่ำให้ครบแล้วบันทึกครั้งเดียว ส่วนที่เหลือเพิ่มได้จากหน้าบุคคล</p>
      </div>

      {options.isPending && <p className="text-mute">กำลังโหลด…</p>}
      {options.isError && <FailureAlert>โหลดข้อมูลหลักสำหรับลงทะเบียนไม่สำเร็จ ลองใหม่อีกครั้ง</FailureAlert>}
      {options.data && (
        <form noValidate onSubmit={onSubmit} className="space-y-5">
          <Part title="ตัวตน">
            <Field label="ชื่อ-สกุล">
              {(id) => (
                <input
                  id={id}
                  className={controlClass}
                  autoComplete="off"
                  value={draft.fullName}
                  onChange={(event) => set('fullName', event.target.value)}
                />
              )}
            </Field>
            <Choice
              legend="เพศ"
              name="sex"
              value={draft.sex}
              options={SEXES.map((sex) => ({ value: sex, label: SEX_LABEL[sex] }))}
              onChange={(sex) => set('sex', sex)}
            />
            <Choice
              legend="ข้อมูลวันเกิด"
              name="birth-precision"
              value={draft.birthPrecision}
              options={BIRTH_PRECISIONS}
              onChange={(precision) => set('birthPrecision', precision)}
            />
            {draft.birthPrecision === 'date' && (
              <DateFields
                legend="วันเกิด"
                value={draft.birthDate}
                onChange={(date) => set('birthDate', date)}
              />
            )}
            {draft.birthPrecision === 'year' && (
              <Field label="ปีเกิด (พ.ศ.)" narrow>
                {(id) => (
                  <input
                    id={id}
                    inputMode="numeric"
                    className={`${controlClass} w-28 tabular-nums`}
                    value={draft.birthYear}
                    onChange={(event) => set('birthYear', event.target.value)}
                  />
                )}
              </Field>
            )}
            <div className="space-y-3 rounded-lg border border-line p-3">
              <p className="text-sm text-mute">
                อายุที่บันทึก (ไม่บังคับ): อายุที่มีคนบอกไว้ เก็บตามที่บอก ไม่นำไปคิดเป็นวันเกิด
              </p>
              <div className="flex flex-wrap gap-3">
                <Field label="อายุที่บันทึก (ปี)" narrow>
                  {(id) => (
                    <input
                      id={id}
                      inputMode="numeric"
                      className={`${controlClass} w-20 tabular-nums`}
                      value={draft.recordedAgeYears}
                      onChange={(event) => set('recordedAgeYears', event.target.value)}
                    />
                  )}
                </Field>
                <Field label="ผู้ให้ข้อมูลอายุ" narrow>
                  {(id) => (
                    <select
                      id={id}
                      className={controlClass}
                      value={draft.recordedAgeSource}
                      onChange={(event) =>
                        set('recordedAgeSource', event.target.value as RecordedAgeSource | '')
                      }
                    >
                      <option value="">เลือก</option>
                      {RECORDED_AGE_SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {RECORDED_AGE_SOURCE_LABEL[source]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <DateFields
                legend="อายุนี้ ณ วันที่"
                value={draft.recordedAgeAsOf}
                onChange={(date) => set('recordedAgeAsOf', date)}
              />
            </div>
          </Part>

          <Part title="เลขประจำตัวประชาชน">
            <p className="text-sm text-mute">ตอนนี้ยังบันทึกเลข 13 หลักไม่ได้ ระบุเหตุที่ยังไม่มีเลขไว้ก่อน</p>
            <Field label="เหตุที่ยังไม่มีเลข">
              {(id) => (
                <select
                  id={id}
                  className={controlClass}
                  value={draft.noNumberReason}
                  onChange={(event) =>
                    set('noNumberReason', event.target.value as NoNationalIdReason | '')
                  }
                >
                  <option value="">เลือกเหตุ</option>
                  {NO_NATIONAL_ID_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {NO_NATIONAL_ID_REASON_LABEL[reason]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </Part>

          <Part title="ที่อยู่">
            <AddressFields draft={draft} options={options.data} set={set} />
            <p className="text-sm text-mute">พิกัดของบ้านเพิ่มได้ภายหลังจากหน้าบุคคล</p>
          </Part>

          <Part title="การประเมิน ADL">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="คะแนน ADL รวม" narrow>
                {(id) => (
                  <span className="flex items-center gap-2">
                    <input
                      id={id}
                      inputMode="numeric"
                      className={`${controlClass} w-20 tabular-nums`}
                      value={draft.adlScore}
                      onChange={(event) => set('adlScore', event.target.value)}
                    />
                    <span className="text-mute tabular-nums">/20</span>
                  </span>
                )}
              </Field>
            </div>
            <DateFields
              legend="วันที่ประเมิน"
              value={draft.adlDate}
              onChange={(date) => set('adlDate', date)}
            />
            <AdlResult level={level} />
          </Part>

          <Part title="หน่วยรับผิดชอบ">
            {choosesUnit ? (
              <Field label="หน่วยรับผิดชอบ">
                {(id) => (
                  <select
                    id={id}
                    className={controlClass}
                    value={draft.responsibleUnit}
                    onChange={(event) => set('responsibleUnit', event.target.value)}
                  >
                    <option value="">เลือกหน่วย</option>
                    {options.data.serviceUnits.map((unit) => (
                      <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
                        {unit.name}
                      </option>
                    ))}
                    <option value={UNASSIGNED}>ยังไม่มีหน่วยรับผิดชอบ</option>
                  </select>
                )}
              </Field>
            ) : (
              <p className="font-semibold">
                {options.data.serviceUnits.find((unit) => unit.serviceUnitId === ownUnitId)?.name ??
                  ownUnitId}{' '}
                (หน่วยของคุณ)
              </p>
            )}
          </Part>

          {missing.length > 0 && <FailureAlert>ยังกรอกไม่ครบ: {missing.join(', ')}</FailureAlert>}
          {register.isError && <FailureAlert>{registrationFailureText(failureCode)}</FailureAlert>}
          <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
            <button
              type="submit"
              disabled={register.isPending}
              className={`${registryPrimaryButtonClass} max-sm:w-full`}
            >
              {register.isPending ? 'กำลังบันทึก…' : 'บันทึกการลงทะเบียน'}
            </button>
            <Link to="/people" className={`${linkClass} text-center`}>
              ยกเลิก
            </Link>
          </div>
        </form>
      )}
    </section>
  );
}

/** One section of the form: a fieldset whose legend is its title. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-line bg-card p-4">
      <legend className="float-left mb-1 w-full text-title font-bold">{title}</legend>
      <div className="clear-left space-y-3">{children}</div>
    </fieldset>
  );
}

/** A labelled field: its 14px Pencil Grey label above it (DESIGN.md, Inputs). */
function Field({
  label,
  narrow = false,
  children,
}: {
  label: string;
  narrow?: boolean;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${narrow ? '' : 'max-w-md'}`}>
      <label htmlFor={id} className="text-sm text-mute">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** A radio group as DESIGN.md's options: 44px targets on a phone, the checked one in the cover colour. */
function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T | '';
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-control font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood sm:min-h-[38px] ${
              value === option.value
                ? 'border-registry bg-ok-tint text-ink'
                : 'border-ctl bg-card text-ink'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="size-4 accent-registry"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A date as day, Thai month and Buddhist Era year (PO 2026-12-13). */
function DateFields({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: DateDraft;
  onChange: (value: DateDraft) => void;
}) {
  const id = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        <span className="flex flex-col gap-1">
          <label htmlFor={`${id}-day`} className="text-label text-mute">
            วัน
          </label>
          <input
            id={`${id}-day`}
            inputMode="numeric"
            className={`${controlClass} w-16 tabular-nums`}
            value={value.day}
            onChange={(event) => onChange({ ...value, day: event.target.value })}
          />
        </span>
        <span className="flex flex-col gap-1">
          <label htmlFor={`${id}-month`} className="text-label text-mute">
            เดือน
          </label>
          <select
            id={`${id}-month`}
            className={controlClass}
            value={value.month}
            onChange={(event) => onChange({ ...value, month: event.target.value })}
          >
            <option value="">เลือก</option>
            {THAI_MONTHS.map((month, index) => (
              <option key={month} value={String(index + 1)}>
                {month}
              </option>
            ))}
          </select>
        </span>
        <span className="flex flex-col gap-1">
          <label htmlFor={`${id}-year`} className="text-label text-mute">
            ปี (พ.ศ.)
          </label>
          <input
            id={`${id}-year`}
            inputMode="numeric"
            className={`${controlClass} w-24 tabular-nums`}
            value={value.year}
            onChange={(event) => onChange({ ...value, year: event.target.value })}
          />
        </span>
      </div>
    </fieldset>
  );
}

/** The subdistrict, then the villages of that subdistrict, from master data. */
function AddressFields({
  draft,
  options,
  set,
}: {
  draft: Draft;
  options: RegistrationOptions;
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
}) {
  const villages =
    options.subdistricts.find((subdistrict) => subdistrict.code === draft.subdistrictCode)
      ?.villages ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-[8rem_1fr_1fr]">
      <Field label="บ้านเลขที่" narrow>
        {(id) => (
          <input
            id={id}
            className={`${controlClass} tabular-nums`}
            value={draft.houseNumber}
            onChange={(event) => set('houseNumber', event.target.value)}
          />
        )}
      </Field>
      <Field label="ตำบล" narrow>
        {(id) => (
          <select
            id={id}
            className={controlClass}
            value={draft.subdistrictCode}
            onChange={(event) => {
              set('subdistrictCode', event.target.value);
              set('villageCode', '');
            }}
          >
            <option value="">เลือกตำบล</option>
            {options.subdistricts.map((subdistrict) => (
              <option key={subdistrict.code} value={subdistrict.code}>
                {subdistrict.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="หมู่บ้าน" narrow>
        {(id) => (
          <select
            id={id}
            className={controlClass}
            disabled={villages.length === 0}
            value={draft.villageCode}
            onChange={(event) => set('villageCode', event.target.value)}
          >
            <option value="">{draft.subdistrictCode ? 'เลือกหมู่บ้าน' : 'เลือกตำบลก่อน'}</option>
            {villages.map((village) => (
              <option key={village.code} value={village.code}>
                ม.{village.villageNumber} {village.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

/** The Dependency Level the score gives under the provisional criteria, as it will be recorded. */
function AdlResult({
  level,
}: {
  level: ReturnType<typeof CURRENT_ADL_CRITERIA.levelOf> | undefined;
}) {
  if (level === undefined) return null;
  if (level === 'socially_active') {
    return (
      <p role="status" className="rounded-lg border-[1.5px] border-ink bg-card p-3">
        ติดสังคม: ยังไม่มีเหตุให้อยู่ในทะเบียน (ตามเกณฑ์ชั่วคราว) จึงยังลงทะเบียนไม่ได้
      </p>
    );
  }
  return (
    <p role="status" className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-sm text-mute">ระดับการพึ่งพา</span>
      <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[level]}</strong>
      <span className="text-sm text-mute">ตามเกณฑ์ชั่วคราว</span>
    </p>
  );
}
