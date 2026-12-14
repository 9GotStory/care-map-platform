import { useEffect, useId, useRef } from 'react';
import { saveOutcomeOf, type RefusalReasons, type SaveOutcome } from '@/lib/failure-code';
import { focusRing } from './form-controls';

/** The three lines of each outcome: what happened, why, and what to do now. */
function linesOf(outcome: SaveOutcome): readonly [string, string, string] {
  return outcome.saved === 'no'
    ? ['ยังไม่ได้บันทึก', outcome.reason, 'ข้อมูลที่กรอกยังอยู่ แก้ไขแล้วบันทึกอีกครั้งได้']
    : ['ยังไม่แน่ใจว่าบันทึกแล้ว', 'ไม่ได้รับคำตอบจากระบบ', 'ตรวจในรายการก่อนบันทึกอีกครั้ง'];
}

/**
 * A save that did not happen, the same on every form (DESIGN.md: Critical Wash, a 1.5px
 * red outline, Critical Ink): that nothing was saved, why, and that what was entered is
 * still there. A save that got no answer says instead that it may have happened, so
 * nobody saves the same thing twice.
 *
 * It takes the focus, so the user who pressed save is told at once; as the focused
 * element it is a group named by its first line, not also a live region, so it is read
 * once. Give it a new `key` for each attempt, so a repeated mistake is told again.
 */
export function SaveFailure({
  takesFocus = true,
  ...from
}: ({ reason: string } | { failure: unknown; reasons: RefusalReasons }) & {
  /** False only where the form already puts the keyboard on the one field to correct. */
  takesFocus?: boolean;
}) {
  const outcome: SaveOutcome =
    'reason' in from
      ? { saved: 'no', reason: from.reason }
      : saveOutcomeOf(from.failure, from.reasons);
  const [what, why, now] = linesOf(outcome);
  const message = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (takesFocus) message.current?.focus();
  }, [takesFocus, why]);
  return (
    <div
      ref={message}
      role={takesFocus ? 'group' : 'alert'}
      aria-labelledby={takesFocus ? `${id}-what` : undefined}
      aria-describedby={takesFocus ? `${id}-why ${id}-now` : undefined}
      tabIndex={takesFocus ? -1 : undefined}
      // The margin keeps the focus outline on screen when the message is scrolled to.
      className={`max-w-xl scroll-my-6 rounded-[8px] border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink ${focusRing}`}
    >
      <p id={`${id}-what`} className="font-bold">
        {what}
      </p>
      <p id={`${id}-why`}>{why}</p>
      <p id={`${id}-now`}>{now}</p>
    </div>
  );
}
