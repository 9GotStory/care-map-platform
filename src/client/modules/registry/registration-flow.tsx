import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { focusField } from '@/components/shell/focus-field';
import {
  controlClass,
  focusRing,
  linkClass,
  type ModuleCover,
} from '@/components/shell/form-controls';
import {
  DateFields,
  ErrorSummary,
  Field,
  invalidControl,
  Part,
} from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { UnsavedGuard } from '@/components/shell/unsaved-guard';
import { useYearCheck } from '@/components/shell/use-year-check';
import { usePageRead } from '@/lib/use-page-read';
import { sessionQueryOptions } from '@/features/session/queries';
import { saveOutcomeOf, type RefusalReasons } from '@/lib/failure-code';
import { CURRENT_ADL_CRITERIA, type DependencyLevel } from '@shared/modules/adl-criteria';
import { NAME_TITLE_TEXT } from '@shared/modules/person-name';
import {
  NAME_PART_MAX_LENGTH,
  NAME_TITLES,
  NO_NATIONAL_ID_REASONS,
  RECORDED_AGE_SOURCES,
  SEXES,
  type NameTitle,
  type NoNationalIdReason,
  type PossibleDuplicates,
  type RecordedAgeSource,
  type RegisterInEmergency,
} from '@shared/schemas/person';
import { RECORDED_AGE_SOURCE_LABEL } from '@/lib/person-labels';
import { Choice } from './choice';
import { DuplicateWarning } from './duplicate-warning';
import { DwellingPicker } from './dwelling-picker';
import { DEPENDENCY_LEVEL_LABEL, NO_NATIONAL_ID_REASON_LABEL, SEX_LABEL } from './people-labels';
import {
  possibleDuplicatesIn,
  registrationOptionsQueryOptions,
  usePeopleSearch,
  type FoundPerson,
  type RegistrationOptions,
} from './people-queries';
import {
  adlScoreOf,
  asksRecordedAge,
  draftOf,
  FIELD_LABEL,
  isChanged,
  type BirthPrecision,
  type RegistrationKind,
  type Draft,
  type DraftField,
  type Problem,
} from './registration-draft';
import { EMPTY_SEARCH, filledFrom, searchedSoFar, type SearchDraft } from './search-draft';
import { SearchStep } from './search-step';
import { ResponsibleUnitField } from './responsible-unit-field';

const BIRTH_PRECISIONS: readonly { value: BirthPrecision; label: string }[] = [
  { value: 'date', label: 'วันเดือนปี' },
  { value: 'year', label: 'ปีเกิดเท่านั้น' },
  { value: 'unknown', label: 'ไม่ทราบ' },
];

/** The history entry the form stands on. It says nothing of who is being registered. */
const FORM_STEP = 'form';

/** What Duplicate Detection compares: a change to any of them asks the question anew. */
const COMPARED = [
  'nameTitle',
  'givenName',
  'familyName',
  'birthPrecision',
  'birthDate',
  'birthYear',
  'subdistrictCode',
  'villageCode',
] as const satisfies readonly (keyof Draft)[];

/** What of a draft is compared, to tell whether an answer is still about it. */
const comparedIn = (draft: Draft) => JSON.stringify(COMPARED.map((field) => draft[field]));

/** The id of a field's control (or group), which the error summary links to. */
const fieldId = (field: DraftField) => `register-${field}`;

const backLinkClass = `${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`;

export interface RegistrationFlowProps<Registration extends RegisterInEmergency> {
  /** The address it stands on: the search and the form are two steps of it in history. */
  path: string;
  /** Where giving it up leads. */
  cancelTo: string;
  kind: RegistrationKind<Registration>;
  register: (registration: Registration) => Promise<{ handle: string }>;
  /** Where saving leads whoever is still here; what must happen wherever they are, `register` does. */
  onRegistered: (registered: { handle: string }) => unknown;
  /** Why the server refused, by its code. */
  reasons: RefusalReasons;
  saveLabel: string;
  /** The colour of the Module whose page it is on. */
  cover: ModuleCover;
  /** The only villages a new Person's address may be in, where not all of them are. */
  villageCodes?: readonly string[];
  /** Whether the responsible unit is named here, where the account's roles do not say it. */
  choosesUnit?: boolean;
  /**
   * What can be done about a Person already registered, besides opening their page, told
   * whether someone is being registered: the two may be the same Person.
   */
  actionFor?: (person: FoundPerson, registering: boolean) => ReactNode;
  /** Such an action is being saved, so nobody is registered meanwhile. */
  acting?: boolean;
}

/**
 * Looking for a Person and then registering one (#12, #14; brief decision 4): the minimum in
 * one form, saved once, since there are no drafts on the server. The rest of the record is
 * added from the person page. The page around it says what it is for.
 */
export function RegistrationFlow<Registration extends RegisterInEmergency>({
  path,
  cancelTo,
  kind,
  register: registering,
  onRegistered,
  reasons,
  saveLabel,
  cover,
  villageCodes,
  choosesUnit: saidToChoose,
  actionFor,
  acting = false,
}: RegistrationFlowProps<Registration>) {
  const session = useQuery(sessionQueryOptions);
  const everyOption = useQuery(registrationOptionsQueryOptions);
  const optionsRead = usePageRead(everyOption);
  const options = everyOption.data && onlyThese(everyOption.data, villageCodes);
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => draftOf(kind));
  const [searchDraft, setSearchDraft] = useState(EMPTY_SEARCH);
  const search = usePeopleSearch();
  /** What the form was filled from; nothing until a search's answer has opened it (#14). */
  const [searched, setSearched] = useState<SearchDraft>();
  const location = useLocation();
  // The form is a step in history, so the browser's Back leads to the search, not away. A
  // page loaded afresh has nothing typed, and begins with the search whatever history says.
  const onForm = searched !== undefined && location.state === FORM_STEP;
  const formGone = !searched && location.state === FORM_STEP;
  useEffect(() => {
    // Else the form would open on a second such step, and Back would lead to it again.
    if (formGone) void navigate(path, { replace: true, state: null });
  }, [formGone, navigate, path]);
  const openForm = () => void navigate(path, { state: FORM_STEP });
  /** Who the last attempt was stopped for, until the next one is answered. */
  const [duplicates, setDuplicates] = useState<PossibleDuplicates>();
  const formHeading = useRef<HTMLHeadingElement>(null);
  /** How many times saving was tried: problems show once it has been, and the summary takes focus each time. */
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  /** A save got no answer, so it may have happened: no later answer or press takes that back. */
  const [maybeSaved, setMaybeSaved] = useState(false);
  const register = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: ({ registration }: { registration: Registration; compared: string }) =>
      registering(registration),
    // Kept while registering anyway, so the button pressed stays under the keyboard.
    // Someone else typed meanwhile was not compared, so the answer is not shown as theirs.
    onError: (failure, { compared }) => {
      setDuplicates(
        compared === comparedIn(latestDraft.current) ? possibleDuplicatesIn(failure) : undefined,
      );
      if (saveOutcomeOf(failure, reasons).saved === 'unknown') setMaybeSaved(true);
    },
  });
  const latestDraft = useRef(draft);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);
  const changedWhileSaving =
    register.isError && !duplicates && possibleDuplicatesIn(register.error) !== undefined;
  const change = (changed: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changed }));
    // The warning is about who was typed then: it goes once someone else may be meant.
    if (duplicates && !register.isPending && COMPARED.some((field) => field in changed)) {
      setDuplicates(undefined);
      register.reset();
    }
  };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => change({ [key]: value });

  const roles = session.data?.kind === 'signed-in' ? session.data.roles : [];
  const ofTheOffice = roles.some((role) => role.role === 'district_health_office_staff');
  const choosesUnit = saidToChoose ?? ofTheOffice;
  const ownUnitId = roles.find((role) => role.role === 'service_unit_staff')?.serviceUnitId;
  const ownUnitName = options?.serviceUnits.find((unit) => unit.serviceUnitId === ownUnitId)?.name;
  const score = adlScoreOf(draft.adlScore);
  const level = score === undefined ? undefined : CURRENT_ADL_CRITERIA.levelOf(score);

  // Checked again as the form changes once saving was tried, so a fixed field stops showing its error.
  const checked = kind.check(draft, choosesUnit);
  const problems: readonly Problem[] =
    attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: DraftField) => problems.find((item) => item.field === field)?.message;
  const birthYearCheck = useYearCheck(draft.birthYear);
  const refusedLevel = attempts > 0 && problems.length === 0 && level === 'socially_active';

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  useEffect(() => {
    if (onForm) formHeading.current?.focus();
  }, [onForm]);

  const save = (registerAnyway?: RegisterInEmergency['registerAnyway']) => {
    // A failure from an earlier save is not left beside this attempt's own message.
    register.reset();
    if ('problems' in checked) {
      setDuplicates(undefined);
      setAttempts((count) => count + 1);
      return;
    }
    if (level === 'socially_active') {
      setDuplicates(undefined);
      setAttempts((count) => count + 1);
      focusField(fieldId('adlScore'));
      return;
    }
    const { registration } = checked;
    register.mutate(
      {
        registration: { ...registration, ...(registerAnyway && { registerAnyway }) },
        compared: comparedIn(draft),
      },
      // Here, not on the mutation: whoever has gone to another page meanwhile is left there.
      { onSuccess: onRegistered },
    );
  };
  const saving = register.isPending || acting;
  const action = actionFor && ((person: FoundPerson) => actionFor(person, register.isPending));
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!saving) save();
  };

  return (
    <div className={`space-y-5 ${cover.chosen}`}>
      {/* Once saved, nothing is lost, though this may still stand while the next page is drawn. */}
      {isChanged(draft, kind) && !register.isSuccess && (
        <UnsavedGuard
          saveSoFar={register.isPending ? 'saving' : maybeSaved ? 'unsure' : 'not_saved'}
          primaryButton={cover.primaryButton}
        />
      )}
      <PageReadState
        read={optionsRead}
        title="โหลดแบบฟอร์มลงทะเบียนไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ลงทะเบียนคนในความดูแล' }}
      />
      {everyOption.data && options && !onForm && (
        <SearchStep
          draft={searchDraft}
          search={search}
          // Someone found may live anywhere: only a new Person's address is kept to the villages.
          options={everyOption.data}
          showsUnit={ofTheOffice}
          formBegun={searched !== undefined}
          formUnsaved={register.isError}
          actionFor={action}
          primaryButton={cover.primaryButton}
          onChange={(changed) => setSearchDraft((current) => ({ ...current, ...changed }))}
          onRegister={(asked) => {
            const earlier = searched ?? EMPTY_SEARCH;
            const soFar = searchedSoFar(earlier, asked);
            const filled = filledFrom(draft, placedIn(options, soFar), placedIn(options, earlier));
            if (COMPARED.some((field) => filled[field] !== draft[field])) change(filled);
            setSearched(soFar);
            openForm();
          }}
          onReturn={openForm}
        />
      )}
      {options && searched && (
        // Kept behind the search, so that going back to look again loses nothing typed or chosen.
        <form noValidate hidden={!onForm} onSubmit={onSubmit} className="space-y-5">
          <div className="space-y-1">
            <button
              type="button"
              className={backLinkClass}
              aria-disabled={register.isPending}
              onClick={() => {
                if (!register.isPending) void navigate(-1);
              }}
            >
              ‹ กลับไปค้นหา
            </button>
            <h2
              ref={formHeading}
              tabIndex={-1}
              className={`w-fit scroll-my-6 rounded-[4px] text-title font-bold ${focusRing}`}
            >
              ข้อมูลของคนใหม่
            </h2>
            <p className="text-sm text-pretty text-mute">
              กรอกข้อมูลขั้นต่ำให้ครบแล้วบันทึกครั้งเดียว ส่วนที่เหลือเพิ่มได้จากหน้าบุคคล
            </p>
          </div>
          <Part title="ตัวตน">
            <p className="text-sm text-pretty text-mute">
              ต้องมีชื่อ ส่วนคำนำหน้าและนามสกุล ถ้าไม่มีหรือไม่ทราบให้เว้นไว้
            </p>
            <div className="grid max-w-2xl items-start gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]">
              <Field
                id={fieldId('nameTitle')}
                label={FIELD_LABEL.nameTitle}
                error={errorOf('nameTitle')}
              >
                {(control) => (
                  <select
                    {...control}
                    className={`${controlClass} ${invalidControl}`}
                    value={draft.nameTitle}
                    onChange={(event) => set('nameTitle', event.target.value as NameTitle | '')}
                  >
                    <option value="">ไม่ระบุ</option>
                    {NAME_TITLES.map((title) => (
                      <option key={title} value={title}>
                        {NAME_TITLE_TEXT[title]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {(['givenName', 'familyName'] as const).map((part) => (
                <Field
                  key={part}
                  id={fieldId(part)}
                  label={FIELD_LABEL[part]}
                  error={errorOf(part)}
                >
                  {(control) => (
                    <input
                      {...control}
                      className={`${controlClass} ${invalidControl}`}
                      autoComplete="off"
                      maxLength={NAME_PART_MAX_LENGTH}
                      value={draft[part]}
                      onChange={(event) => set(part, event.target.value)}
                    />
                  )}
                </Field>
              ))}
            </div>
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
                error={errorOf('birthYear') ?? birthYearCheck.problem}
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
                    onBlur={birthYearCheck.onBlur}
                  />
                )}
              </Field>
            )}
            {asksRecordedAge(draft) && (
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
                  offersToday
                  onChange={(date) => set('recordedAgeAsOf', date)}
                />
              </div>
            )}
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
            <DwellingPicker
              idPrefix="register"
              draft={draft}
              options={options}
              onChange={change}
              errorOf={errorOf}
            />
          </Part>

          {kind.asksAdl && (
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
                offersToday
                onChange={(date) => set('adlDate', date)}
              />
              <AdlResult level={level} />
            </Part>
          )}

          <Part title={FIELD_LABEL.responsibleUnit}>
            {choosesUnit ? (
              <ResponsibleUnitField
                id={fieldId('responsibleUnit')}
                value={draft.responsibleUnit}
                units={options.serviceUnits}
                error={errorOf('responsibleUnit')}
                onChange={(unit) => set('responsibleUnit', unit)}
              />
            ) : (
              <p className="font-semibold">
                {ownUnitName ? `${ownUnitName} (หน่วยของคุณ)` : 'หน่วยของคุณ'}
              </p>
            )}
          </Part>

          {problems.length > 0 && (
            <ErrorSummary ref={summary} problems={problems} labels={FIELD_LABEL} idOf={fieldId} />
          )}
          {refusedLevel && (
            // The keyboard is already on the score to correct; the message is still announced.
            <SaveFailure
              key={attempts}
              reason="คะแนน ADL นี้อยู่ในระดับติดสังคม จึงยังไม่มีเหตุให้อยู่ในทะเบียน ตรวจคะแนนอีกครั้ง"
              takesFocus={false}
            />
          )}
          {duplicates && (
            <DuplicateWarning
              key={duplicates.seen}
              shown={duplicates}
              showsUnit={ofTheOffice}
              saving={register.isPending}
              blocked={saving}
              actionFor={action}
              onRegisterAnyway={() => save({ seen: duplicates.seen })}
            />
          )}
          {register.isError &&
            !duplicates &&
            (changedWhileSaving ? (
              <SaveFailure reason="ข้อมูลเปลี่ยนไประหว่างบันทึก ตรวจแล้วกดบันทึกอีกครั้ง" />
            ) : (
              <SaveFailure failure={register.error} reasons={reasons} />
            ))}
          <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
            {!duplicates && (
              <SaveButton
                label={saveLabel}
                saving={register.isPending}
                blocked={saving}
                className={`${cover.primaryButton} max-sm:w-full`}
              />
            )}
            <Link to={cancelTo} className={`${backLinkClass} justify-center`}>
              ยกเลิก
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

/** What was looked for, without a place that the form does not offer. */
function placedIn(options: RegistrationOptions, searched: SearchDraft): SearchDraft {
  const offered = options.subdistricts.some(({ villages }) =>
    villages.some(({ code }) => code === searched.villageCode),
  );
  return offered ? searched : { ...searched, subdistrictCode: '', villageCode: '' };
}

/** The options with only these villages, and only the subdistricts that hold any of them. */
function onlyThese(
  options: RegistrationOptions,
  villageCodes: readonly string[] | undefined,
): RegistrationOptions {
  if (!villageCodes) return options;
  return {
    ...options,
    subdistricts: options.subdistricts
      .map((subdistrict) => ({
        ...subdistrict,
        villages: subdistrict.villages.filter(({ code }) => villageCodes.includes(code)),
      }))
      .filter(({ villages }) => villages.length > 0),
  };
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
