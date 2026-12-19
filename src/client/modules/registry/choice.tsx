import { wiring } from '@/components/shell/field-wiring';
import { choiceOutline } from './choice-style';

/**
 * A radio group as DESIGN.md's options: 44px targets on a phone, label and radio
 * one target. The checked option takes the cover colour of the page's Module as its outline;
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
  /** A `hint` says what choosing it does; options with one stand under each other. */
  options: readonly { value: T; label: string; hint?: string }[];
  error?: string;
  onChange: (value: T) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div
        className={
          options.some(({ hint }) => hint) ? 'flex max-w-md flex-col gap-2' : 'flex flex-wrap gap-2'
        }
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-card px-3 text-control font-semibold text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood sm:min-h-[38px] ${choiceOutline(
              value === option.value,
              error !== undefined,
            )}`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="size-4 accent-module"
            />
            {option.hint ? (
              <span className="py-2">
                {option.label}{' '}
                <span className="block text-sm font-normal text-pretty text-mute">
                  {option.hint}
                </span>
              </span>
            ) : (
              option.label
            )}
          </label>
        ))}
      </div>
      {message}
    </fieldset>
  );
}
