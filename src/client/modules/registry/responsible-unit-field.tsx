import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { NO_UNIT } from './people-labels';
import type { RegistrationOptions } from './people-queries';
import { FIELD_LABEL, UNASSIGNED } from './registration-draft';

/** The Primary Responsible Unit the District Health Office names, or Unassigned (ADR-0007). */
export function ResponsibleUnitField({
  id,
  value,
  units,
  error,
  onChange,
}: {
  id: string;
  value: string;
  units: RegistrationOptions['serviceUnits'];
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={FIELD_LABEL.responsibleUnit} error={error}>
      {(control) => (
        <select
          {...control}
          className={`${controlClass} ${invalidControl}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">เลือกหน่วย</option>
          {units.map((unit) => (
            <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
              {unit.name}
            </option>
          ))}
          <option value={UNASSIGNED}>{NO_UNIT}</option>
        </select>
      )}
    </Field>
  );
}
