import type { ReactNode } from 'react';
import { wiring } from '@/components/shell/field-wiring';

/** Whose cover colour a chosen row takes (DESIGN.md, The Cover Colour Rule). */
export type RowTone = 'flood' | 'haze';

/** A row once chosen: its Module's cover colour outlines it over that colour's wash. */
const CHOSEN: Record<RowTone, string> = {
  flood: 'has-checked:border-flood has-checked:bg-flood-tint accent-flood',
  haze: 'has-checked:border-haze has-checked:bg-haze-tint accent-haze',
};

// Focused, a row shows Focus Blue, which equals River Blue, in any Module (DESIGN.md, Buttons).
const rowClass = (tone: RowTone, invalid: boolean) =>
  `flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-[8px] border bg-card px-3 py-1.5 text-control font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood ${CHOSEN[tone]} ${
    invalid ? 'border-crit' : 'border-line hover:border-mute'
  }`;

/** One option of a set of rows. `note`: a word on what the option already is, read out after it. */
export interface RowOption<T extends string> {
  value: T;
  label: string;
  glyph?: ReactNode;
  note?: string;
}

/** A choice of one, each a DESIGN.md status option: a 46px row, outlined and washed once chosen. */
export function RadioRows<T extends string>({
  id,
  legend,
  legendClass,
  value,
  options,
  error,
  onChange,
  tone = 'flood',
  columns = 1,
}: {
  id: string;
  legend: string;
  legendClass: string;
  value: T | '';
  options: readonly RowOption<T>[];
  error?: string;
  onChange: (value: T) => void;
  tone?: RowTone;
  /** Two short options stand side by side, where each still has room for its words. */
  columns?: 1 | 2;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']}>
      <legend className={legendClass}>{legend}</legend>
      <div className={`grid gap-1.5 ${columns === 2 ? 'grid-cols-2' : ''}`}>
        {options.map((option) => (
          <label key={option.value} className={rowClass(tone, error !== undefined)}>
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
              className="size-[18px] shrink-0 outline-none"
            />
            {option.glyph}
            <RowWords id={id} option={option} />
          </label>
        ))}
      </div>
      {message}
    </fieldset>
  );
}

/** A choice of any number, none included: the same rows, each with a checkbox. */
export function CheckRows<T extends string>({
  id,
  legend,
  legendClass,
  values,
  options,
  onChange,
  tone = 'flood',
}: {
  id: string;
  legend: string;
  legendClass: string;
  values: readonly T[];
  options: readonly Pick<RowOption<T>, 'value' | 'label'>[];
  onChange: (values: T[]) => void;
  tone?: RowTone;
}) {
  return (
    <fieldset id={id}>
      <legend className={legendClass}>{legend}</legend>
      <div className="grid gap-1.5">
        {options.map((option) => (
          <label key={option.value} className={rowClass(tone, false)}>
            <input
              type="checkbox"
              name={id}
              value={option.value}
              checked={values.includes(option.value)}
              // Kept in the order they are offered, whatever order they were chosen in.
              onChange={(event) =>
                onChange(
                  options
                    .map(({ value }) => value)
                    .filter((value) =>
                      value === option.value ? event.target.checked : values.includes(value),
                    ),
                )
              }
              className="size-[18px] shrink-0 outline-none"
            />
            <RowWords id={id} option={option} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RowWords<T extends string>({ id, option }: { id: string; option: RowOption<T> }) {
  return (
    <>
      <span id={`${id}-${option.value}-label`} className="min-w-0 text-balance break-words">
        {option.label}
      </span>
      {option.note !== undefined && (
        <span id={`${id}-${option.value}-note`} className="ml-auto text-sm font-normal text-mute">
          {option.note}
        </span>
      )}
    </>
  );
}
