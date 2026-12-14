import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type Ref } from 'react';
import { Link, useNavigate } from 'react-router';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { usePageRead } from '@/lib/use-page-read';
import {
  controlClass,
  linkClass,
  registryPrimaryButtonClass,
} from '@/components/shell/form-controls';
import { sessionQueryOptions } from '@/features/session/queries';
import { useDocumentTitle } from '@/lib/use-document-title';
import { CURRENT_ADL_CRITERIA, type DependencyLevel } from '@shared/modules/adl-criteria';
import {
  NO_NATIONAL_ID_REASONS,
  RECORDED_AGE_SOURCES,
  SEXES,
  type NoNationalIdReason,
  type RecordedAgeSource,
} from '@shared/schemas/person';
import { DeviceLocation } from './device-location';
import { Choice, DateFields, Field, invalidControl, Part } from './form-fields';
import {
  DEPENDENCY_LEVEL_LABEL,
  NO_NATIONAL_ID_REASON_LABEL,
  RECORDED_AGE_SOURCE_LABEL,
  REGISTRATION_REFUSAL,
  SEX_LABEL,
} from './people-labels';
import {
  registerPerson,
  registrationOptionsQueryOptions,
  type RegistrationOptions,
} from './people-queries';
import {
  adlScoreOf,
  EMPTY_DRAFT,
  FIELD_LABEL,
  registrationOf,
  UNASSIGNED,
  type BirthPrecision,
  type Draft,
  type DraftField,
  type Problem,
} from './registration-draft';

const BIRTH_PRECISIONS: readonly { value: BirthPrecision; label: string }[] = [
  { value: 'date', label: 'วันเดือนปี' },
  { value: 'year', label: 'ปีเกิดเท่านั้น' },
  { value: 'unknown', label: 'ไม่ทราบ' },
];

/** The id of a field's control (or group), which the error summary links to. */
const fieldId = (field: DraftField) => `register-${field}`;

/** Moves focus to a field: its control, or the first control of its group. */
function focusField(field: DraftField) {
  const element = document.getElementById(fieldId(field));
  const target =
    element instanceof HTMLFieldSetElement ? element.querySelector('input, select') : element;
  if (target instanceof HTMLElement) target.focus();
}

const backLinkClass = `${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`;

/**
 * Registering a Person (#12; brief decision 4): the minimum in one form of five
 * sections, saved once, since there are no drafts on the server. The rest of the
 * record is added from the new person page.
 */
export function RegisterPersonPage() {
  useDocumentTitle('ลงทะเบียนคนใหม่');
  const session = useQuery(sessionQueryOptions);
  const options = useQuery(registrationOptionsQueryOptions);
  const optionsRead = usePageRead(options);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** How many times saving was tried: problems show once it has been, and the summary takes focus each time. */
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const register = useMutation({
    mutationFn: registerPerson,
    // Replace the form in history, so going back never offers a second registration.
    onSuccess: ({ handle }) =>
      navigate(`/person#${handle}`, { replace: true, state: { registered: true } }),
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const roles = session.data?.kind === 'signed-in' ? session.data.roles : [];
  const choosesUnit = roles.some((role) => role.role === 'district_health_office_staff');
  const ownUnitId = roles.find((role) => role.role === 'service_unit_staff')?.serviceUnitId;
  const ownUnitName = options.data?.serviceUnits.find(
    (unit) => unit.serviceUnitId === ownUnitId,
  )?.name;
  const score = adlScoreOf(draft.adlScore);
  const level = score === undefined ? undefined : CURRENT_ADL_CRITERIA.levelOf(score);

  // Checked again as the form changes once saving was tried, so a fixed field stops showing its error.
  const checked = registrationOf(draft, choosesUnit);
  const problems: readonly Problem[] =
    attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: DraftField) => problems.find((item) => item.field === field)?.message;
  const refusedLevel = attempts > 0 && problems.length === 0 && level === 'socially_active';

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // A failure from an earlier save is not left beside this attempt's own message.
    register.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
      return;
    }
    if (level === 'socially_active') {
      setAttempts((count) => count + 1);
      focusField('adlScore');
      return;
    }
    register.mutate(checked.registration);
  };

  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to="/people" className={backLinkClass}>
          ‹ คนในความดูแล
        </Link>
        <h1 className="text-xl leading-snug font-bold tracking-[-0.01em] text-balance sm:text-2xl">
          ลงทะเบียนคนใหม่
        </h1>
        <p className="text-sm text-pretty text-mute">
          กรอกข้อมูลขั้นต่ำให้ครบแล้วบันทึกครั้งเดียว ส่วนที่เหลือเพิ่มได้จากหน้าบุคคล
        </p>
      </div>

      <PageReadState
        read={optionsRead}
        title="โหลดแบบฟอร์มลงทะเบียนไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ลงทะเบียนคนในความดูแล' }}
      />
      {options.data && (
        <form noValidate onSubmit={onSubmit} className="space-y-5">
          <Part title="ตัวตน">
            <Field
              id={fieldId('fullName')}
              label={FIELD_LABEL.fullName}
              error={errorOf('fullName')}
            >
              {(control) => (
                <input
                  {...control}
                  className={`${controlClass} ${invalidControl}`}
                  autoComplete="off"
                  value={draft.fullName}
                  onChange={(event) => set('fullName', event.target.value)}
                />
              )}
            </Field>
            <Choice
              id={fieldId('sex')}
              legend={FIELD_LABEL.sex}
              name="sex"
              value={draft.sex}
              error={errorOf('sex')}
              options={SEXES.map((sex) => ({ value: sex, label: SEX_LABEL[sex] }))}
              onChange={(sex) => set('sex', sex)}
            />
            <Choice
              id={fieldId('birthPrecision')}
              legend={FIELD_LABEL.birthPrecision}
              name="birth-precision"
              value={draft.birthPrecision}
              error={errorOf('birthPrecision')}
              options={BIRTH_PRECISIONS}
              onChange={(precision) => set('birthPrecision', precision)}
            />
            {draft.birthPrecision === 'date' && (
              <DateFields
                id={fieldId('birthDate')}
                legend={FIELD_LABEL.birthDate}
                value={draft.birthDate}
                error={errorOf('birthDate')}
                onChange={(date) => set('birthDate', date)}
              />
            )}
            {draft.birthPrecision === 'year' && (
              <Field
                id={fieldId('birthYear')}
                label={FIELD_LABEL.birthYear}
                error={errorOf('birthYear')}
                narrow
              >
                {(control) => (
                  <input
                    {...control}
                    inputMode="numeric"
                    maxLength={4}
                    className={`${controlClass} ${invalidControl} w-28 tabular-nums`}
                    value={draft.birthYear}
                    onChange={(event) => set('birthYear', event.target.value)}
                  />
                )}
              </Field>
            )}
            <div className="space-y-3 pt-1">
              <p className="text-sm text-pretty text-mute">
                อายุที่มีคนบอกไว้ (ไม่บังคับ): เก็บตามที่บอก ไม่นำไปคิดเป็นวันเกิด
              </p>
              <div className="flex flex-wrap gap-3">
                <Field
                  id={fieldId('recordedAgeYears')}
                  label={FIELD_LABEL.recordedAgeYears}
                  error={errorOf('recordedAgeYears')}
                  narrow
                >
                  {(control) => (
                    <input
                      {...control}
                      inputMode="numeric"
                      maxLength={3}
                      className={`${controlClass} ${invalidControl} w-20 tabular-nums`}
                      value={draft.recordedAgeYears}
                      onChange={(event) => set('recordedAgeYears', event.target.value)}
                    />
                  )}
                </Field>
                <Field
                  id={fieldId('recordedAgeSource')}
                  label={FIELD_LABEL.recordedAgeSource}
                  error={errorOf('recordedAgeSource')}
                  narrow
                >
                  {(control) => (
                    <select
                      {...control}
                      className={`${controlClass} ${invalidControl}`}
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
                id={fieldId('recordedAgeAsOf')}
                legend={FIELD_LABEL.recordedAgeAsOf}
                value={draft.recordedAgeAsOf}
                error={errorOf('recordedAgeAsOf')}
                onChange={(date) => set('recordedAgeAsOf', date)}
              />
            </div>
          </Part>

          <Part title="เลขประจำตัวประชาชน">
            <p className="text-sm text-pretty text-mute">
              ตอนนี้ยังบันทึกเลข 13 หลักไม่ได้ ถ้ามีเลขแล้วให้เลือก “มีเลขแล้ว รอบันทึกในระบบ”
            </p>
            <Field
              id={fieldId('noNumberReason')}
              label={FIELD_LABEL.noNumberReason}
              error={errorOf('noNumberReason')}
            >
              {(control) => (
                <select
                  {...control}
                  className={`${controlClass} ${invalidControl}`}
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

          <Part title="ที่อยู่อาศัย">
            <AddressFields draft={draft} options={options.data} set={set} errorOf={errorOf} />
            <DeviceLocation
              value={draft.deviceLocation}
              onChange={(fix) => set('deviceLocation', fix)}
            />
          </Part>

          <Part title="การประเมิน ADL">
            <Field
              id={fieldId('adlScore')}
              label={FIELD_LABEL.adlScore}
              error={errorOf('adlScore')}
              narrow
            >
              {(control) => (
                <span className="flex items-center gap-2">
                  <input
                    {...control}
                    inputMode="numeric"
                    maxLength={2}
                    className={`${controlClass} ${invalidControl} w-20 tabular-nums`}
                    value={draft.adlScore}
                    onChange={(event) => set('adlScore', event.target.value)}
                  />
                  <span className="text-mute tabular-nums">/20</span>
                </span>
              )}
            </Field>
            <DateFields
              id={fieldId('adlDate')}
              legend={FIELD_LABEL.adlDate}
              value={draft.adlDate}
              error={errorOf('adlDate')}
              onChange={(date) => set('adlDate', date)}
            />
            <AdlResult level={level} />
          </Part>

          <Part title={FIELD_LABEL.responsibleUnit}>
            {choosesUnit ? (
              <Field
                id={fieldId('responsibleUnit')}
                label={FIELD_LABEL.responsibleUnit}
                error={errorOf('responsibleUnit')}
              >
                {(control) => (
                  <select
                    {...control}
                    className={`${controlClass} ${invalidControl}`}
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
                {ownUnitName ? `${ownUnitName} (หน่วยของคุณ)` : 'หน่วยของคุณ'}
              </p>
            )}
          </Part>

          {problems.length > 0 && <ErrorSummary ref={summary} problems={problems} />}
          {refusedLevel && (
            // The keyboard is already on the score to correct; the message is still announced.
            <SaveFailure
              key={attempts}
              reason="คะแนน ADL นี้อยู่ในระดับติดสังคม จึงยังไม่มีเหตุให้อยู่ในทะเบียน ตรวจคะแนนอีกครั้ง"
              takesFocus={false}
            />
          )}
          {register.isError && (
            <SaveFailure failure={register.error} reasons={REGISTRATION_REFUSAL} />
          )}
          <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
            <SaveButton
              label="บันทึกการลงทะเบียน"
              saving={register.isPending}
              className={`${registryPrimaryButtonClass} max-sm:w-full`}
            />
            <Link to="/people" className={`${backLinkClass} justify-center`}>
              ยกเลิก
            </Link>
          </div>
        </form>
      )}
    </section>
  );
}

/**
 * What stops the form from being saved, each a link to its field. It takes focus
 * on every try, so a long form on a phone never leaves its errors out of sight.
 */
function ErrorSummary({
  ref,
  problems,
}: {
  ref: Ref<HTMLDivElement>;
  problems: readonly Problem[];
}) {
  const go = (field: DraftField) => (event: MouseEvent) => {
    event.preventDefault();
    focusField(field);
  };
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="max-w-xl space-y-2 rounded-lg border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
    >
      <p className="font-semibold">ยังบันทึกไม่ได้ แก้ {problems.length} รายการนี้ก่อน</p>
      <ul className="space-y-1">
        {problems.map((problem) => (
          <li key={problem.field}>
            <a
              href={`#${fieldId(problem.field)}`}
              onClick={go(problem.field)}
              className="rounded-[4px] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
            >
              {FIELD_LABEL[problem.field]}: {problem.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The subdistrict, then the villages of that subdistrict, from master data. */
function AddressFields({
  draft,
  options,
  set,
  errorOf,
}: {
  draft: Draft;
  options: RegistrationOptions;
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
  errorOf: (field: DraftField) => string | undefined;
}) {
  const villages =
    options.subdistricts.find((subdistrict) => subdistrict.code === draft.subdistrictCode)
      ?.villages ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-[8rem_1fr_1fr]">
      <Field
        id={fieldId('houseNumber')}
        label={FIELD_LABEL.houseNumber}
        error={errorOf('houseNumber')}
        narrow
      >
        {(control) => (
          <input
            {...control}
            className={`${controlClass} ${invalidControl} tabular-nums`}
            value={draft.houseNumber}
            onChange={(event) => set('houseNumber', event.target.value)}
          />
        )}
      </Field>
      <Field id="register-subdistrict" label="ตำบล" narrow>
        {(control) => (
          <select
            {...control}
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
      <Field
        id={fieldId('villageCode')}
        label={FIELD_LABEL.villageCode}
        error={errorOf('villageCode')}
        narrow
      >
        {(control) => (
          <select
            {...control}
            className={`${controlClass} ${invalidControl}`}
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
function AdlResult({ level }: { level: DependencyLevel | undefined }) {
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
      <span className="text-sm text-mute">ระดับภาวะพึ่งพิง</span>
      <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[level]}</strong>
      <span className="text-sm text-mute">ตามเกณฑ์ชั่วคราว</span>
    </p>
  );
}
