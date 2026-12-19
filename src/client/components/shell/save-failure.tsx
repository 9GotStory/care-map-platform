import { saveOutcomeOf, type RefusalReasons, type SaveOutcome } from '@/lib/failure-code';
import { FailureMessage } from './failure-message';

/** The three lines of each outcome: what happened, why, and what to do now. */
function linesOf(
  outcome: SaveOutcome,
  doing: string,
  whenNotSaved: string | null,
  whenUnsure: string,
): readonly [string, ...string[]] {
  return outcome.saved === 'no'
    ? [`ยังไม่ได้${doing}`, outcome.reason, ...(whenNotSaved ? [whenNotSaved] : [])]
    : [`ยังไม่แน่ใจว่า${doing}แล้ว`, 'ไม่ได้รับคำตอบจากระบบ', whenUnsure];
}

/**
 * A save that did not happen, the same on every form (DESIGN.md: Critical Wash, a 1.5px
 * red outline, Critical Ink): that nothing was saved, why, and that what was entered is
 * still there. A save that got no answer says instead that it may have happened, so
 * nobody saves the same thing twice. Give it a new `key` for each attempt.
 */
export function SaveFailure({
  takesFocus,
  doing = 'บันทึก',
  whenNotSaved = 'ข้อมูลที่กรอกยังอยู่ แก้ไขแล้วบันทึกอีกครั้งได้',
  whenUnsure = 'ตรวจในรายการก่อนบันทึกอีกครั้ง',
  ...from
}: ({ reason: string } | { failure: unknown; reasons: RefusalReasons }) & {
  /** False only where the form already puts the keyboard on the one field to correct. */
  takesFocus?: boolean;
  /** What the button pressed does, in its own word, where that is not to save a form. */
  doing?: string;
  /** What to do when nothing was saved, where nothing entered is still there; null for nothing. */
  whenNotSaved?: string | null;
  /** What to do when it may have been saved, where that is not to look before saving again. */
  whenUnsure?: string;
}) {
  const outcome: SaveOutcome =
    'reason' in from
      ? { saved: 'no', reason: from.reason }
      : saveOutcomeOf(from.failure, from.reasons);
  const [what, ...details] = linesOf(outcome, doing, whenNotSaved, whenUnsure);
  return <FailureMessage tone="critical" what={what} details={details} takesFocus={takesFocus} />;
}
