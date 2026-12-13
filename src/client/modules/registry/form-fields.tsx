import { useId, type ReactNode } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { THAI_MONTHS } from '@/lib/thai-date';
import type { DateDraft } from './registration-draft';

/** One section of a registry form: a fieldset whose legend is its title. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-line bg-card p-4">
      <legend className="float-left mb-1 w-full text-title font-bold">{title}</legend>
      <div className="clear-left space-y-3">{children}</div>
    </fieldset>
  );
}

/** A labelled field: its 14px Pencil Grey label above it (DESIGN.md, Inputs). */
export function Field({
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

/**
 * A radio group as DESIGN.md's options: 44px targets on a phone, label and radio
 * one target. The checked option takes the registry cover colour as its outline;
 * no registry wash is approved yet (#106), so it borrows none.
 */
export function Choice<T extends string>({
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
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-card px-3 text-control font-semibold text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood sm:min-h-[38px] ${
              value === option.value
                ? 'border-[1.5px] border-registry'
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
    </fieldset>
  );
}

/** A date as day, Thai month and Buddhist Era year (PO 2026-12-13). */
export function DateFields({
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
