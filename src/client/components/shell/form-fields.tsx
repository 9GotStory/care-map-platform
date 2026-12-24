import type { MouseEvent, ReactNode, Ref } from 'react';
import { todayDraft, yearProblemOf, type DateDraft } from '@/lib/date-draft';
import { THAI_MONTHS } from '@/lib/thai-date';
import { focusField } from './focus-field';
import { wiring, type ControlProps } from './field-wiring';
import { controlClass } from './form-controls';
import { smallLinkClass } from './page-style';
import { useYearCheck } from './use-year-check';

/** A control's red outline while it is invalid (DESIGN.md: Critical for what blocks saving). */
export const invalidControl = 'aria-invalid:border-[1.5px] aria-invalid:border-crit';

/** One section of a form: a fieldset whose legend is its title, as a heading. */
export function Part({
  title,
  heading: Heading = 'h2',
  children,
}: {
  title: string;
  /** The level below whatever the form itself stands under. */
  heading?: 'h2' | 'h4';
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-line bg-card p-4">
      <legend className="float-left mb-1 w-full">
        <Heading className="text-title font-bold">{title}</Heading>
      </legend>
      <div className="clear-left space-y-3">{children}</div>
    </fieldset>
  );
}

/** A labelled field: its 14px Pencil Grey label above it and its error, if any, below (DESIGN.md, Inputs). */
export function Field({
  id,
  label,
  error,
  narrow = false,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  narrow?: boolean;
  children: (control: ControlProps) => ReactNode;
}) {
  const { control, message } = wiring(id, error);
  return (
    <div className={`flex flex-col gap-1 ${narrow ? '' : 'max-w-md'}`}>
      <label htmlFor={id} className="text-sm text-mute">
        {label}
      </label>
      {children(control)}
      {message}
    </div>
  );
}

/** A date as day, Thai month and Buddhist Era year (PO 2026-12-13), on one row at every width. */
export function DateFields({
  id,
  legend,
  value,
  error,
  offersToday = false,
  onChange,
}: {
  id: string;
  legend: string;
  value: DateDraft;
  error?: string;
  /** Offers today in Thailand at a press, where it is a likely answer; it is never filled in unasked. */
  offersToday?: boolean;
  onChange: (value: DateDraft) => void;
}) {
  const yearCheck = useYearCheck(value.year);
  const shown = error ?? yearCheck.problem;
  const { control, message } = wiring(id, shown);
  const { 'aria-invalid': invalid, 'aria-describedby': describedBy } = control;
  // A year that is not one is wrong by itself; anything else is wrong with the date as a whole.
  const onlyYear = yearProblemOf(value.year) !== undefined;
  return (
    <fieldset
      id={id}
      aria-describedby={onlyYear ? undefined : describedBy}
      className="max-w-sm space-y-1"
    >
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="relative">
        {offersToday && (
          // On the legend's line, its 44px reaching over the gap above it, so that it takes no
          // height of its own on a phone.
          <button
            type="button"
            // The visible word first, so it can be called by what it shows (WCAG 2.5.3).
            aria-label={`วันนี้ (${legend})`}
            onClick={() => onChange(todayDraft(Date.now()))}
            className={`${smallLinkClass} absolute right-0 bottom-full min-w-11 items-end justify-end pb-1 sm:min-w-0`}
          >
            วันนี้
          </button>
        )}
        <div className="grid grid-cols-[4rem_minmax(0,1fr)_5.5rem] gap-2">
          <span className="flex flex-col gap-1">
            <label htmlFor={`${id}-day`} className="text-label text-mute">
              วัน
            </label>
            <input
              id={`${id}-day`}
              inputMode="numeric"
              maxLength={2}
              aria-invalid={onlyYear ? undefined : invalid}
              className={`${controlClass} ${invalidControl} w-full tabular-nums`}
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
              aria-invalid={onlyYear ? undefined : invalid}
              className={`${controlClass} ${invalidControl} w-full`}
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
              maxLength={4}
              aria-invalid={invalid}
              aria-describedby={onlyYear ? describedBy : undefined}
              className={`${controlClass} ${invalidControl} w-full tabular-nums`}
              value={value.year}
              onChange={(event) => onChange({ ...value, year: event.target.value })}
              onBlur={yearCheck.onBlur}
            />
          </span>
        </div>
      </div>
      {message}
    </fieldset>
  );
}

/**
 * What stops a form from being saved, each a link to its field. It takes focus
 * on every try, so a long form on a phone never leaves its errors out of sight.
 */
export function ErrorSummary<F extends string>({
  ref,
  cannot = 'บันทึก',
  problems,
  labels,
  idOf,
}: {
  ref: Ref<HTMLDivElement>;
  /** What the problems stop: saving, unless the form does something else. */
  cannot?: string;
  problems: readonly { field: F; message: string }[];
  labels: Readonly<Record<F, string>>;
  idOf: (field: F) => string;
}) {
  const go = (field: F) => (event: MouseEvent) => {
    event.preventDefault();
    focusField(idOf(field));
  };
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="max-w-xl space-y-2 rounded-lg border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
    >
      <p className="font-semibold">
        ยัง{cannot}ไม่ได้ แก้ {problems.length} รายการนี้ก่อน
      </p>
      <ul className="space-y-1">
        {problems.map((problem) => (
          <li key={problem.field}>
            <a
              href={`#${idOf(problem.field)}`}
              onClick={go(problem.field)}
              className="rounded-[4px] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
            >
              {labels[problem.field]}: {problem.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
