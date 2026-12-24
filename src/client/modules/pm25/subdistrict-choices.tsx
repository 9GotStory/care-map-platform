import { wiring } from '@/components/shell/field-wiring';
import { checkboxClass } from '@/components/shell/form-controls';
import type { Episode } from './episode-queries';
import { legendClass } from './pm25-style';
import { SubdistrictName } from './subdistrict-name';

export type Subdistrict = NonNullable<Episode['decision']>['subdistricts'][number];

/** An episode's area: whole subdistricts, those of its area so far ticked to begin with. */
export function SubdistrictChoices({
  id,
  legend,
  subdistricts,
  chosen,
  error,
  onChange,
}: {
  id: string;
  legend: string;
  /** Every subdistrict the area may hold. */
  subdistricts: readonly Subdistrict[];
  chosen: ReadonlySet<string>;
  error?: string;
  onChange: (chosen: ReadonlySet<string>) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className={legendClass}>{legend}</legend>
      <ul
        className={`grid gap-x-4 rounded-lg border bg-card px-3 py-1 sm:grid-cols-2 ${error ? 'border-[1.5px] border-crit' : 'border-ctl'}`}
      >
        {subdistricts.map(({ code, name }) => (
          <li key={code}>
            <label className="flex min-h-11 items-center gap-2.5 sm:min-h-9">
              <input
                type="checkbox"
                checked={chosen.has(code)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.target.checked) next.add(code);
                  else next.delete(code);
                  onChange(next);
                }}
                className={`${checkboxClass} accent-haze`}
              />
              <span>
                <SubdistrictName subdistrict={{ code, name }} />
              </span>
            </label>
          </li>
        ))}
      </ul>
      {message}
    </fieldset>
  );
}
