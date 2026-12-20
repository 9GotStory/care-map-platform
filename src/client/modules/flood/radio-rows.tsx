import type { ReactNode } from 'react';
import { wiring } from '@/components/shell/field-wiring';

/** A choice of one, each a DESIGN.md status option: a 46px row, River Blue outline and wash once chosen. */
export function RadioRows<T extends string>({
  id,
  legend,
  legendClass,
  value,
  options,
  error,
  onChange,
}: {
  id: string;
  legend: string;
  legendClass: string;
  value: T | '';
  /** `note`: a word on what the option already is, after its label and read out after it. */
  options: readonly { value: T; label: string; glyph?: ReactNode; note?: string }[];
  error?: string;
  onChange: (value: T) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']}>
      <legend className={legendClass}>{legend}</legend>
      <div className="grid gap-1.5">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-[8px] border bg-card px-3 text-control font-semibold has-checked:border-flood has-checked:bg-flood-tint has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood ${
              error === undefined ? 'border-line hover:border-mute' : 'border-crit'
            }`}
          >
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              // A note is the option's description, not part of its name.
              {...(option.note !== undefined && {
                'aria-labelledby': `${id}-${option.value}-label`,
                'aria-describedby': `${id}-${option.value}-note`,
              })}
              // The whole row is outlined for it.
              className="size-[18px] shrink-0 accent-flood outline-none"
            />
            {option.glyph}
            <span id={`${id}-${option.value}-label`}>{option.label}</span>
            {option.note !== undefined && (
              <span
                id={`${id}-${option.value}-note`}
                className="ml-auto text-sm font-normal text-mute"
              >
                {option.note}
              </span>
            )}
          </label>
        ))}
      </div>
      {message}
    </fieldset>
  );
}
