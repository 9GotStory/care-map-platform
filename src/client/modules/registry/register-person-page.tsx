import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  controlClass,
  FailureAlert,
  linkClass,
  registryPrimaryButtonClass,
} from '@/components/shell/form-controls';
import { sessionQueryOptions } from '@/features/session/queries';
import { CURRENT_ADL_CRITERIA, type DependencyLevel } from '@shared/modules/adl-criteria';
import {
  NO_NATIONAL_ID_REASONS,
  RECORDED_AGE_SOURCES,
  SEXES,
  type NoNationalIdReason,
  type RecordedAgeSource,
} from '@shared/schemas/person';
import { Choice, DateFields, Field, Part } from './form-fields';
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
import {
  adlScoreOf,
  EMPTY_DRAFT,
  registrationOf,
  UNASSIGNED,
  type BirthPrecision,
  type Draft,
} from './registration-draft';

const BIRTH_PRECISIONS: readonly { value: BirthPrecision; label: string }[] = [
  { value: 'date', label: 'วันเดือนปี' },
  { value: 'year', label: 'ปีเกิดเท่านั้น' },
  { value: 'unknown', label: 'ไม่ทราบ' },
];

/**
 * Registering a Person (#12; brief decision 4): the minimum in one form of five
 * sections, saved once, since there are no drafts on the server. The rest of the
 * record is added from the new person page.
 */
export function RegisterPersonPage() {
  const session = useQuery(sessionQueryOptions);
  const options = useQuery(registrationOptionsQueryOptions);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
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
  const ownUnitName = options.data?.serviceUnits.find(
    (unit) => unit.serviceUnitId === ownUnitId,
  )?.name;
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

          <Part title="หน่วยบริการหลักที่รับผิดชอบ">
            {choosesUnit ? (
              <Field label="หน่วยบริการหลักที่รับผิดชอบ">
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
                {ownUnitName ? `${ownUnitName} (หน่วยของคุณ)` : 'หน่วยของคุณ'}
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
