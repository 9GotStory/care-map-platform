import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { controlClass, registryPrimaryButtonClass } from '@/components/shell/form-controls';
import {
  DateFields,
  ErrorSummary,
  Field,
  invalidControl,
  Part,
} from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { type DateDraft, dateOf, NOT_ENTERED, todayDraft } from '@/lib/date-draft';
import { failureCode } from '@/lib/failure-code';
import { thaiCalendarDateAt } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import {
  CARE_NETWORK_NAME_MAX_LENGTH,
  CAREGIVER_ROLES,
  type AddCaregiver,
  type CaregiverRole,
} from '@shared/schemas/care-network';
import { Choice } from './choice';
import { CannotOpen, RecordIsClosed } from './cannot-open';
import { CAREGIVER_ROLE_LABEL } from '@/lib/person-labels';
import { CARE_NETWORK_REFUSAL } from './people-labels';
import {
  addCaregiver,
  personQueryOptions,
  usePersonChange,
  type PersonView,
} from './people-queries';
import { NOT_CHOSEN } from './registration-draft';
import { savedState } from './saved-state';

const FIELD_LABEL = { name: 'ชื่อผู้ดูแล', role: 'บทบาท', from: 'ดูแลตั้งแต่วันที่' } as const;
type CaregiverField = keyof typeof FIELD_LABEL;
const fieldId = (field: CaregiverField) => `caregiver-${field}`;

/** Who the Caregiver is: someone named as typed, or a co-resident already in the registry. */
const TYPED = 'typed';
const linkedValue = (handle: string) => `person:${handle}`;

interface CaregiverDraft {
  who: string;
  name: string;
  role: CaregiverRole | '';
  primary: boolean;
  from: DateDraft;
}

/** The Caregiver the draft names, or what is still wrong with it. */
function caregiverOf(
  draft: CaregiverDraft,
  today: string,
): { caregiver: AddCaregiver } | { problems: { field: CaregiverField; message: string }[] } {
  const problems: { field: CaregiverField; message: string }[] = [];
  const name = draft.name.trim();
  if (draft.who === TYPED && name === '') problems.push({ field: 'name', message: NOT_ENTERED });
  if (draft.role === '') problems.push({ field: 'role', message: NOT_CHOSEN });
  const from = dateOf(draft.from);
  if ('problem' in from) problems.push({ field: 'from', message: from.problem });
  else if (from.date > today) problems.push({ field: 'from', message: 'วันที่ต้องไม่เลยวันนี้' });
  if (problems.length > 0 || draft.role === '' || !('date' in from)) return { problems };
  return {
    caregiver: {
      who: draft.who === TYPED ? { name } : { person: draft.who.slice(linkedValue('').length) },
      role: draft.role,
      primary: draft.primary,
      effectiveDate: from.date,
    },
  };
}

/**
 * Adding a Caregiver (#16; #1 story 106): named as typed, or linked to someone in
 * the registry who lives in the same house, so they are not typed twice. The first
 * Caregiver is the Primary Caregiver unless unticked. The handle travels in the
 * fragment, as on the person page.
 */
export function AddCaregiverPage() {
  useDocumentTitle('เพิ่มผู้ดูแล');
  const location = useLocation();
  const handle = location.hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN') {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การเพิ่มผู้ดูแลเริ่มได้จากหน้าบุคคลของคนในความรับผิดชอบของคุณเท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>เพิ่มผู้ดูแล</h1>
      </div>
      {read.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : person.data.vitalStatus === 'deceased' ? (
        <RecordIsClosed />
      ) : (
        <CaregiverForm handle={handle} person={person.data} />
      )}
    </section>
  );
}

function CaregiverForm({ handle, person }: { handle: string; person: PersonView }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<CaregiverDraft>(() => ({
    who: TYPED,
    name: '',
    role: '',
    // The first Caregiver is the one to call first, unless the user says otherwise.
    primary: !person.caregivers.some((caregiver) => caregiver.primary),
    from: todayDraft(Date.now()),
  }));
  const currentPrimary = person.caregivers.find((caregiver) => caregiver.primary);
  // Today as the form opened: nobody becomes a Caregiver after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const add = usePersonChange(
    handle,
    (caregiver: AddCaregiver) => addCaregiver(handle, caregiver),
    // Replace the form in history, so going back never offers the same Caregiver again.
    () =>
      void navigate(`/person#${handle}`, {
        replace: true,
        state: savedState({ kind: 'caregiverAdded' }),
      }),
  );
  const checked = caregiverOf(draft, today);
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: CaregiverField) => problems.find((item) => item.field === field)?.message;
  const set = <K extends keyof CaregiverDraft>(key: K, value: CaregiverDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    add.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
      return;
    }
    add.mutate(checked.caregiver);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <Part title="ผู้ดูแล">
        <p className="font-semibold">ผู้ดูแลของ {person.fullName}</p>
        {person.coResidents.length > 0 && (
          <Choice
            id="caregiver-who"
            legend="ผู้ดูแลคือ"
            name="caregiver-who"
            value={draft.who}
            options={[
              ...person.coResidents.map((resident) => ({
                value: linkedValue(resident.handle),
                label: resident.fullName,
              })),
              { value: TYPED, label: 'คนอื่น (พิมพ์ชื่อ)' },
            ]}
            onChange={(who) => set('who', who)}
          />
        )}
        {draft.who === TYPED && (
          <Field id={fieldId('name')} label={FIELD_LABEL.name} error={errorOf('name')}>
            {(control) => (
              <input
                {...control}
                autoComplete="off"
                maxLength={CARE_NETWORK_NAME_MAX_LENGTH}
                className={`${controlClass} ${invalidControl}`}
                value={draft.name}
                onChange={(event) => set('name', event.target.value)}
              />
            )}
          </Field>
        )}
        <Choice
          id={fieldId('role')}
          legend={FIELD_LABEL.role}
          name="caregiver-role"
          value={draft.role}
          options={CAREGIVER_ROLES.map((role) => ({
            value: role,
            label: CAREGIVER_ROLE_LABEL[role],
          }))}
          error={errorOf('role')}
          onChange={(role) => set('role', role)}
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 sm:min-h-[38px]">
          <input
            type="checkbox"
            checked={draft.primary}
            onChange={(event) => set('primary', event.target.checked)}
            className="size-4 accent-registry"
          />
          เป็นผู้ดูแลหลัก
        </label>
        {draft.primary && currentPrimary && (
          <p className="text-sm text-pretty text-mute">{currentPrimary.name} จะไม่เป็นผู้ดูแลหลักแล้ว</p>
        )}
        <DateFields
          id={fieldId('from')}
          legend={FIELD_LABEL.from}
          value={draft.from}
          error={errorOf('from')}
          onChange={(from) => set('from', from)}
        />
      </Part>
      {problems.length > 0 && (
        <ErrorSummary ref={summary} problems={problems} labels={FIELD_LABEL} idOf={fieldId} />
      )}
      {add.isError && <SaveFailure failure={add.error} reasons={CARE_NETWORK_REFUSAL} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="บันทึกผู้ดูแล"
          saving={add.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}
