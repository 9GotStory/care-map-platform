import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import { wiring } from '@/components/shell/field-wiring';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD, STATUSES } from './status-labels';
import { optionClass, radioClass } from './status-style';

/** The five statuses, each with its glyph and its word. */
export function StatusOptions({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: EvacuationStatus | '';
  error?: string;
  onChange: (status: EvacuationStatus) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="mt-3">
      <legend className="sr-only">สถานะใหม่</legend>
      <div className="grid gap-1.5">
        {STATUSES.map((status) => (
          <label key={status} className={optionClass(error !== undefined)}>
            <input
              type="radio"
              name={id}
              value={status}
              checked={value === status}
              onChange={() => onChange(status)}
              className={radioClass}
            />
            <StatusGlyph status={status} />
            {STATUS_WORD[status]}
          </label>
        ))}
      </div>
      {message}
    </fieldset>
  );
}
