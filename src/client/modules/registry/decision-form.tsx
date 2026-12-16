import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { focusField } from '@/components/shell/focus-field';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { DECISION_REASON_MISSING, ReasonField } from './reason-field';

/**
 * One decision on an open item, with the reason it always needs (Spec #4 story 10): nothing
 * is sent without one. What the decision does is said beside its button, which is no more
 * prominent than any other answer.
 */
export function DecisionForm({
  title,
  reason,
  setReason,
  action,
  effect,
  saving,
  failure,
  clearFailure,
  onDecide,
  children,
}: {
  title: string;
  reason: string;
  setReason: (reason: string) => void;
  action: string;
  effect: ReactNode;
  saving: boolean;
  failure: ReactNode;
  clearFailure: () => void;
  onDecide: () => void;
  /** Any other answer, beside the first. */
  children?: ReactNode;
}) {
  const [checked, setChecked] = useState(false);
  const id = useId();
  const reasonId = `${id}-reason`;
  const missing = reason.trim() === '';
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setChecked(true);
    if (missing) {
      clearFailure();
      focusField(reasonId);
      return;
    }
    onDecide();
  };
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <h3 id={`${id}-title`} className="text-title font-bold">
        {title}
      </h3>
      <ReasonField
        id={reasonId}
        value={reason}
        error={checked && missing ? DECISION_REASON_MISSING : undefined}
        onChange={setReason}
      />
      {failure}
      <p id={`${id}-effect`} className="text-sm text-pretty text-mute">
        {effect}
      </p>
      <div className="flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label={action}
          saving={saving}
          describedBy={`${id}-effect`}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        {children}
      </div>
    </form>
  );
}
