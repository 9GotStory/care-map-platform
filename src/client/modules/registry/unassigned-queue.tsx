import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusField } from '@/components/shell/focus-field';
import {
  controlClass,
  focusRing,
  registryPrimaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { usePageRead } from '@/lib/use-page-read';
import { REASON_MAX_LENGTH, type UnitAssignment } from '@shared/schemas/work-queues';
import { Choice } from './choice';
import { ASSIGNMENT_REFUSAL } from './people-labels';
import { PEOPLE_KEY, PERSON_KEY, registrationOptionsQueryOptions } from './people-queries';
import {
  assignUnit,
  unassignedPageQueryOptions,
  WORK_QUEUES_KEY,
  type UnassignedPerson,
} from './work-queue-queries';

/** Where a Person lives, or that no village is recorded: never a blank (Spec #4 story 90). */
function WhereText({ person }: { person: UnassignedPerson }) {
  const { village, subdistrict } = person;
  if (village === null) return <DataQualityTag>ยังไม่บันทึกหมู่บ้าน</DataQualityTag>;
  return (
    <span>
      {village.name} ม.{village.villageNumber}
      {subdistrict && ` · ต.${subdistrict.name}`}
    </span>
  );
}

/**
 * The units a Service Area suggests, said as a suggestion and never as a choice made
 * (stories 89, 90): nothing is applied by itself, and no suggestion is said plainly.
 */
function SuggestionText({ suggestion }: { suggestion: UnassignedPerson['suggestion'] }) {
  if (suggestion.kind === 'none') return <span className="text-mute">ไม่มีหน่วยที่แนะนำ</span>;
  return (
    // The unit is what decides the row, so it reads in ink; the words around it stay quiet.
    <span className="text-mute">
      หน่วยที่แนะนำจากพื้นที่บริการ:{' '}
      <span className="font-semibold text-ink">
        {suggestion.units.map((unit) => unit.name).join(', ')}
      </span>
    </span>
  );
}

/**
 * The Unassigned queue (Spec #4 stories 88–91): every Active, not Deceased Person
 * nobody is responsible for, with their village and a suggested unit. A dense list on
 * a desktop; the same rows as cards on a phone.
 */
export function UnassignedQueue() {
  // The page is kept in the address beside the tab, so back and reload return to it.
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  const setPage = (next: number) =>
    setSearch(
      (current) => {
        const params = new URLSearchParams(current);
        if (next === 1) params.delete('page');
        else params.set('page', String(next));
        return params;
      },
      { replace: true },
    );
  const people = useQuery({
    ...unassignedPageQueryOptions(page),
    placeholderData: keepPreviousData,
  });
  const read = usePageRead(people);
  // Which Person is being assigned stays on this screen, never in the address (story 19).
  const [open, setOpen] = useState<string | null>(null);
  // Each row's button, so the keyboard returns to the row a closed form came from.
  const rowButtons = useRef(new Map<string, HTMLButtonElement>());
  const close = (handle: string) => {
    setOpen(null);
    rowButtons.current.get(handle)?.focus();
  };
  const [assigned, setAssigned] = useState<{ key: number; fullName: string; unit: string } | null>(
    null,
  );

  if (read.status !== 'ready' || people.data === undefined) {
    return (
      <PageReadState
        read={read}
        title="โหลดรายชื่อคนที่ยังไม่มีหน่วยรับผิดชอบไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ทำงานของ สสอ.' }}
      />
    );
  }
  // The row has left the list, so the saved assignment is said above it, once.
  const notice = assigned && (
    <div className="mb-3">
      <SavedNotice
        key={assigned.key}
      >{`มอบหมาย ${assigned.fullName} ให้ ${assigned.unit} แล้ว`}</SavedNotice>
    </div>
  );
  if (people.data.people.length === 0) {
    return (
      <>
        {notice}
        <div className="max-w-xl rounded-xl border border-line bg-card p-6">
          <p className="font-semibold">ไม่มีคนที่ยังไม่มีหน่วยรับผิดชอบ</p>
          <p className="mt-1 text-sm text-mute">คนที่ลงทะเบียนโดยยังไม่มีหน่วยบริการหลักที่รับผิดชอบจะปรากฏที่นี่</p>
        </div>
      </>
    );
  }
  return (
    <>
      {notice}
      <ul className="tabular-nums max-sm:space-y-2.5 sm:divide-y sm:divide-rule sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card">
        {people.data.people.map((person) => (
          <li
            key={person.handle}
            className="grid gap-x-4 gap-y-0.5 px-4 py-[9px] hover:bg-row-hover max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:grid-cols-[minmax(10rem,1.2fr)_minmax(10rem,1.2fr)_minmax(12rem,1.6fr)_auto] sm:items-center"
          >
            {/* The handle is this session's own, as on the list of people: never an identifier (story 19). */}
            <Link
              to={`/person#${person.handle}`}
              className={`justify-self-start rounded-[4px] font-semibold text-ink hover:underline max-sm:text-title max-sm:font-bold ${focusRing}`}
            >
              {person.fullName}
            </Link>
            <span className="text-body max-sm:text-sm">
              <WhereText person={person} />
            </span>
            <span className="text-body max-sm:text-sm">
              <SuggestionText suggestion={person.suggestion} />
            </span>
            <button
              type="button"
              ref={(element) => {
                if (element) rowButtons.current.set(person.handle, element);
                else rowButtons.current.delete(person.handle);
              }}
              // The visible words first, then whose row it is (WCAG 2.5.3, label in name).
              aria-label={`มอบหมายหน่วยให้ ${person.fullName}`}
              aria-expanded={open === person.handle}
              // One assignment at a time: another row would throw away what was typed.
              disabled={open !== null && open !== person.handle}
              onClick={() => {
                setAssigned(null);
                if (open === person.handle) close(person.handle);
                else setOpen(person.handle);
              }}
              className={`${secondaryButtonClass} max-sm:mt-2 max-sm:w-full sm:justify-self-end`}
            >
              มอบหมายหน่วย
            </button>
            {open === person.handle && (
              <AssignmentForm
                person={person}
                onCancel={() => close(person.handle)}
                onAssigned={(unit) => {
                  setOpen(null);
                  setAssigned({ key: Date.now(), fullName: person.fullName, unit });
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {(page > 1 || people.data.hasMore) && (
        <nav aria-label="หน้ารายชื่อ" className="mt-3 flex items-center justify-end gap-3">
          <span className="text-sm text-mute tabular-nums">หน้า {page}</span>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            หน้าก่อน
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!people.data.hasMore}
            onClick={() => setPage(page + 1)}
          >
            หน้าถัดไป
          </button>
        </nav>
      )}
    </>
  );
}

type AssignmentField = 'unit' | 'reason';

/**
 * Assigning a unit to one Person (stories 91, 95): no unit is chosen in advance, a
 * suggested one included, and the reason is required. The choices are the Service
 * Units of master data, so the District Health Office is never among them.
 */
function AssignmentForm({
  person,
  onCancel,
  onAssigned,
}: {
  person: UnassignedPerson;
  onCancel: () => void;
  onAssigned: (unitName: string) => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const options = useQuery(registrationOptionsQueryOptions);
  const optionsRead = usePageRead(options);
  const [serviceUnitId, setServiceUnitId] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const suggested = person.suggestion.kind === 'units' ? person.suggestion.units : [];
  // The suggested units are offered once, as radios; the list holds every other unit.
  const otherUnits = (options.data?.serviceUnits ?? []).filter(
    (unit) => !suggested.some((s) => s.serviceUnitId === unit.serviceUnitId),
  );
  // A suggested unit is chosen among the radios; any other, in the list.
  const choseSuggested = suggested.some((unit) => unit.serviceUnitId === serviceUnitId);
  const unitName =
    [...suggested, ...otherUnits].find((unit) => unit.serviceUnitId === serviceUnitId)?.name ?? '';
  const assign = useMutation({
    mutationFn: (assignment: UnitAssignment) => assignUnit(person.handle, assignment),
    onSuccess: async () => {
      // The Person now has a unit: the queue, its count and every list of people change.
      await queryClient.invalidateQueries({ queryKey: WORK_QUEUES_KEY });
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      await queryClient.invalidateQueries({ queryKey: PERSON_KEY });
      onAssigned(unitName);
    },
  });
  const problems: Partial<Record<AssignmentField, string>> = {
    ...(serviceUnitId === '' && { unit: 'เลือกหน่วยบริการหลักที่รับผิดชอบ' }),
    ...(reason.trim() === '' && { reason: 'ระบุเหตุผลของการมอบหมาย' }),
  };
  const errorOf = (field: AssignmentField) => (checked ? problems[field] : undefined);
  // With a suggestion, a missing unit is said at the suggestion, the first place to choose one.
  const unitFieldId = suggested.length > 0 ? `${id}-suggested` : `${id}-unit`;
  const fieldIdOf: Record<AssignmentField, string> = { unit: unitFieldId, reason: `${id}-reason` };
  const heading = useRef<HTMLHeadingElement>(null);
  // A form opened in place of its button takes the keyboard (as master-data-page.tsx's do).
  useEffect(() => heading.current?.focus(), []);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (assign.isPending) return;
    assign.reset();
    setChecked(true);
    const first = (['unit', 'reason'] as const).find((field) => problems[field] !== undefined);
    if (first !== undefined) {
      focusField(fieldIdOf[first]);
      return;
    }
    assign.mutate({ serviceUnitId, reason: reason.trim() });
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') onCancel();
      }}
      className="mt-2 space-y-3 rounded-xl border border-line bg-paper p-4 sm:col-span-full"
    >
      <h2
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className={`rounded-[4px] text-title font-bold ${focusRing}`}
      >
        {/* The name is in the row above; a screen reader hears whose form it is. */}
        มอบหมายหน่วย<span className="sr-only">ให้ {person.fullName}</span>
      </h2>
      {optionsRead.status !== 'ready' ? (
        <PageReadState read={optionsRead} title="โหลดรายชื่อหน่วยบริการไม่สำเร็จ" />
      ) : (
        <>
          {suggested.length > 0 && (
            <Choice
              id={`${id}-suggested`}
              legend="หน่วยที่แนะนำจากพื้นที่บริการ"
              name={`${id}-suggested`}
              value={choseSuggested ? serviceUnitId : ''}
              options={suggested.map((unit) => ({ value: unit.serviceUnitId, label: unit.name }))}
              error={errorOf('unit')}
              onChange={setServiceUnitId}
            />
          )}
          <Field
            id={`${id}-unit`}
            label={suggested.length > 0 ? 'หรือเลือกหน่วยอื่น' : 'หน่วยบริการหลักที่รับผิดชอบ'}
            error={suggested.length > 0 ? undefined : errorOf('unit')}
          >
            {(control) => (
              <select
                {...control}
                value={choseSuggested ? '' : serviceUnitId}
                onChange={(event) => setServiceUnitId(event.target.value)}
                className={`${controlClass} ${invalidControl}`}
              >
                <option value="">เลือกหน่วย</option>
                {otherUnits.map((unit) => (
                  <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
                    {unit.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id={`${id}-reason`} label="เหตุผล" error={errorOf('reason')}>
            {(control) => (
              <textarea
                {...control}
                value={reason}
                maxLength={REASON_MAX_LENGTH}
                onChange={(event) => setReason(event.target.value)}
                className={`${textareaClass} ${invalidControl}`}
              />
            )}
          </Field>
          {assign.isError && <SaveFailure failure={assign.error} reasons={ASSIGNMENT_REFUSAL} />}
          <div className="flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
            <SaveButton
              label="บันทึกการมอบหมาย"
              saving={assign.isPending}
              className={`${registryPrimaryButtonClass} max-sm:w-full`}
            />
            <button
              type="button"
              onClick={onCancel}
              className={`${secondaryButtonClass} max-sm:w-full`}
            >
              ยกเลิก
            </button>
          </div>
        </>
      )}
    </form>
  );
}
