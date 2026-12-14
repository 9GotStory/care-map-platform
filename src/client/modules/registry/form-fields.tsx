import type { MouseEvent, ReactNode, Ref } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { THAI_MONTHS } from '@/lib/thai-date';
import { focusField } from './focus-field';
import type { DateDraft } from './registration-draft';

/** A control's wiring: its id, and when invalid, the message that describes it. */
export interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

const errorIdOf = (id: string) => `${id}-error`;

/** Props for a control that may be invalid, and the error line shown under it. */
function wiring(id: string, error: string | undefined) {
  return {
    control: {
      id,
      ...(error ? { 'aria-invalid': true as const, 'aria-describedby': errorIdOf(id) } : {}),
    },
    message: error ? (
      <p id={errorIdOf(id)} className="text-sm font-semibold text-crit-ink">
        {error}
      </p>
    ) : null,
  };
}

/** A control's red outline while it is invalid (DESIGN.md: Critical for what blocks saving). */
export const invalidControl = 'aria-invalid:border-[1.5px] aria-invalid:border-crit';

/** One section of a registry form: a fieldset whose legend is its title, as a heading. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-line bg-card p-4">
      <legend className="float-left mb-1 w-full">
        <h2 className="text-title font-bold">{title}</h2>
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

/**
 * A radio group as DESIGN.md's options: 44px targets on a phone, label and radio
 * one target. The checked option takes the registry cover colour as its outline;
 * no registry wash is approved yet (#106), so it borrows none.
 */
export function Choice<T extends string>({
  id,
  legend,
  name,
  value,
  options,
  error,
  onChange,
}: {
  id: string;
  legend: string;
  name: string;
  value: T | '';
  options: readonly { value: T; label: string }[];
  error?: string;
  onChange: (value: T) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-card px-3 text-control font-semibold text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood sm:min-h-[38px] ${
              value === option.value
                ? 'border-[1.5px] border-registry'
                : error
                  ? 'border-[1.5px] border-crit'
                  : 'border border-ctl hover:border-mute'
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
      {message}
    </fieldset>
  );
}

/** A date as day, Thai month and Buddhist Era year (PO 2026-12-13), on one row at every width. */
export function DateFields({
  id,
  legend,
  value,
  error,
  onChange,
}: {
  id: string;
  legend: string;
  value: DateDraft;
  error?: string;
  onChange: (value: DateDraft) => void;
}) {
  const { control, message } = wiring(id, error);
  const invalid = control['aria-invalid'];
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="grid max-w-sm grid-cols-[4rem_minmax(0,1fr)_5.5rem] gap-2">
        <span className="flex flex-col gap-1">
          <label htmlFor={`${id}-day`} className="text-label text-mute">
            วัน
          </label>
          <input
            id={`${id}-day`}
            inputMode="numeric"
            maxLength={2}
            aria-invalid={invalid}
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
            aria-invalid={invalid}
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
            className={`${controlClass} ${invalidControl} w-full tabular-nums`}
            value={value.year}
            onChange={(event) => onChange({ ...value, year: event.target.value })}
          />
        </span>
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
  problems,
  labels,
  idOf,
}: {
  ref: Ref<HTMLDivElement>;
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
      <p className="font-semibold">ยังบันทึกไม่ได้ แก้ {problems.length} รายการนี้ก่อน</p>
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
