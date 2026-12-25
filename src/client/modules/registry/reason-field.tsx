import { textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { REASON_MAX_LENGTH } from '@shared/schemas/work-queues';

/** What a decision without its reason is told (Spec #4 story 10). */
export const DECISION_REASON_MISSING = 'ระบุเหตุผลของการตัดสิน';

/** Why the office decides as it does, on every queue (Spec #4 story 10). */
export function ReasonField({
  id,
  label = 'เหตุผล',
  value,
  error,
  onChange,
}: {
  id: string;
  /** What reason it asks for, where another was given before. */
  label?: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={label} error={error}>
      {(control) => (
        <textarea
          {...control}
          value={value}
          maxLength={REASON_MAX_LENGTH}
          onChange={(event) => onChange(event.target.value)}
          className={`${textareaClass} ${invalidControl}`}
        />
      )}
    </Field>
  );
}
