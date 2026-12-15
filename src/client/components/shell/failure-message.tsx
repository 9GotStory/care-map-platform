import { useEffect, useId, useRef } from 'react';
import { focusRing } from './form-controls';

/** Red only where something was to be saved; a read that failed is in ink (DESIGN.md). */
const TONE = {
  critical: 'border-crit bg-crit-tint text-crit-ink',
  ink: 'border-ink bg-card text-ink',
} as const;

/**
 * Why a press of a form's button came to nothing: what happened, then why and what to do.
 *
 * It takes the focus, so the user who pressed is told at once; as the focused element it is
 * a group named by its first line, not also a live region, so it is read once. Give it a
 * new `key` for each attempt, so a repeated mistake is told again.
 */
export function FailureMessage({
  tone,
  what,
  details,
  takesFocus = true,
}: {
  tone: keyof typeof TONE;
  what: string;
  details: readonly string[];
  /** False only where the form already puts the keyboard on the one field to correct. */
  takesFocus?: boolean;
}) {
  const message = useRef<HTMLDivElement>(null);
  const id = useId();
  const said = details.join(' ');
  useEffect(() => {
    if (takesFocus) message.current?.focus();
  }, [takesFocus, said]);
  return (
    <div
      ref={message}
      role={takesFocus ? 'group' : 'alert'}
      aria-labelledby={takesFocus ? `${id}-what` : undefined}
      aria-describedby={takesFocus ? `${id}-details` : undefined}
      tabIndex={takesFocus ? -1 : undefined}
      // The margin keeps the focus outline on screen when the message is scrolled to.
      className={`max-w-xl scroll-my-6 rounded-[8px] border-[1.5px] p-4 ${TONE[tone]} ${focusRing}`}
    >
      <p id={`${id}-what`} className="font-bold">
        {what}
      </p>
      <div id={`${id}-details`}>
        {details.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}
