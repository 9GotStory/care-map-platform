import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { focusField } from '@/components/shell/focus-field';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { DECISION_REASON_MISSING, ReasonField } from './reason-field';

/** Tells the button of the other answer from the first's. */
const OTHER = 'other';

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
  other,
  reasonLabel,
  reasonMissing = DECISION_REASON_MISSING,
  takesFocus = false,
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
  /** The other answer the same reason may be given for, beside the first and no less prominent. */
  other?: { action: string; effect: ReactNode; saving: boolean; onDecide: () => void };
  /** What the reason is called, and what is said without one, where it is no decision of the office's. */
  reasonLabel?: string;
  reasonMissing?: string;
  /** Whether the keyboard goes to it once it shows, as to a form that a button opened. */
  takesFocus?: boolean;
  /** Any other way on, beside the answers. */
  children?: ReactNode;
}) {
  const [checked, setChecked] = useState(false);
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) heading.current?.focus();
  }, [takesFocus]);
  const reasonId = `${id}-reason`;
  const missing = reason.trim() === '';
  const blocked = saving || (other?.saving ?? false);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (blocked) return;
    setChecked(true);
    if (missing) {
      clearFailure();
      focusField(reasonId);
      return;
    }
    const { submitter } = event.nativeEvent as SubmitEvent;
    if (other && submitter?.getAttribute('value') === OTHER) other.onDecide();
    else onDecide();
  };
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <h3
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className={`rounded-[4px] text-title font-bold ${focusRing}`}
      >
        {title}
      </h3>
      <ReasonField
        id={reasonId}
        label={reasonLabel}
        value={reason}
        error={checked && missing ? reasonMissing : undefined}
        onChange={setReason}
      />
      {failure}
      <div className="space-y-1 text-sm text-pretty text-mute">
        <p id={`${id}-effect`}>{effect}</p>
        {other && <p id={`${id}-other-effect`}>{other.effect}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label={action}
          saving={saving}
          blocked={blocked}
          describedBy={`${id}-effect`}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        {other && (
          <SaveButton
            label={other.action}
            saving={other.saving}
            blocked={blocked}
            value={OTHER}
            describedBy={`${id}-other-effect`}
            className={`${secondaryButtonClass} max-sm:w-full`}
          />
        )}
        {children}
      </div>
    </form>
  );
}
