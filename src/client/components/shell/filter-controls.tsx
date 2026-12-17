import { useId, type FormEvent, type ReactNode } from 'react';
import { focusRing, linkClass } from './form-controls';

/** The white box every filter stands in: 38px, 44px on a phone. */
const plainBoxClass =
  'inline-flex h-11 max-w-full items-center rounded-lg border border-ctl bg-card text-sm tabular-nums max-sm:w-full sm:h-[38px]';
const boxClass = `${plainBoxClass} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-flood hover:bg-soft`;

/** DESIGN.md's Filter select: one white box holding its Pencil Grey label and its value. */
export function FilterSelect({
  label,
  value,
  onChange,
  all,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What choosing nothing is called, where nothing may be chosen. */
  all?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <span className={boxClass}>
      <label htmlFor={id} className="shrink-0 pl-3 text-mute max-sm:w-20">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 rounded-lg bg-transparent pr-1.5 pl-2 font-semibold text-ink outline-none max-sm:text-body-phone"
      >
        {all !== undefined && <option value="">{all}</option>}
        {children}
      </select>
    </span>
  );
}

/**
 * A Filter select over what the list itself names. A value kept in the address from before,
 * which the list names no longer, stays shown as `gone`.
 */
export function NamedFilter({
  value,
  named,
  gone,
  ...select
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  all: string;
  named: readonly { key: string; name: string }[];
  gone: string;
}) {
  return (
    <FilterSelect {...select} value={value ?? ''}>
      {named.map(({ key, name }) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
      {value !== undefined && !named.some(({ key }) => key === value) && (
        <option value={value}>{gone}</option>
      )}
    </FilterSelect>
  );
}

/** DESIGN.md's Checkbox filter: the same box, with a 17px checkbox tinted River Blue. */
export function CheckboxFilter({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className={`${boxClass} cursor-pointer gap-2 px-3 font-medium text-ink`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-[17px] shrink-0 accent-flood outline-none"
      />
      {children}
    </label>
  );
}

/** The same box holding words to look for, sent when asked. Emptied, it looks for nothing at once. */
export function SearchFilter({
  label,
  value,
  onChange,
  onSearch,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSearch: (value: string) => void;
}) {
  const id = useId();
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(value);
  };
  return (
    <form
      role="search"
      onSubmit={onSubmit}
      className={`${plainBoxClass} has-[input:focus]:outline-2 has-[input:focus]:outline-offset-2 has-[input:focus]:outline-flood`}
    >
      <label htmlFor={id} className="shrink-0 pl-3 text-mute max-sm:w-20">
        {label}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={200}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          if (event.target.value === '') onSearch('');
        }}
        className="h-full min-w-0 flex-1 bg-transparent px-2 font-semibold text-ink outline-none max-sm:text-body-phone sm:w-44"
      />
      <button
        type="submit"
        className={`h-full shrink-0 rounded-r-lg border-l border-ctl px-3 font-semibold text-ink hover:bg-soft ${focusRing}`}
      >
        ค้น
      </button>
    </form>
  );
}

export function ClearFilters({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className={`${linkClass} min-h-11 px-1 text-sm sm:min-h-0`}
    >
      ล้างตัวกรอง
    </button>
  );
}
