import { controlClass } from '@/components/shell/form-controls';
import { DateFields, Field, invalidControl } from '@/components/shell/form-fields';
import type { MomentDraft, MomentPart } from '@/lib/moment-draft';

/** When something happened: its day, and beside it the time, typed on the 24-hour clock. */
export function MomentFields({
  ids,
  labels,
  value,
  errors,
  onChange,
}: {
  ids: Record<MomentPart, string>;
  labels: Record<MomentPart, string>;
  value: MomentDraft;
  errors: Partial<Record<MomentPart, string>>;
  onChange: (value: MomentDraft) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-3">
      {/* As narrow as its three fields allow, so that the time fits beside it in the update panel. */}
      <div className="max-w-sm min-w-0 flex-1 basis-[17.5rem]">
        <DateFields
          id={ids.on}
          legend={labels.on}
          value={value.on}
          error={errors.on}
          onChange={(on) => onChange({ ...value, on })}
        />
      </div>
      {/* Beside the date, level with its fields, which have a second line of labels. */}
      <div className="sm:pt-6">
        <Field id={ids.time} label={labels.time} error={errors.time} narrow>
          {(control) => (
            <span className="flex items-center gap-2">
              <input
                {...control}
                inputMode="numeric"
                autoComplete="off"
                maxLength={5}
                className={`${controlClass} ${invalidControl} w-20 tabular-nums`}
                value={value.time}
                onChange={(event) => onChange({ ...value, time: event.target.value })}
              />
              <span aria-hidden="true" className="text-mute">
                น.
              </span>
            </span>
          )}
        </Field>
      </div>
    </div>
  );
}
