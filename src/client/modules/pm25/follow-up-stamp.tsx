import type { FollowUpState } from '@shared/schemas/pm25-follow-up';
import { focusRing } from '@/components/shell/form-controls';
import { StampGlyph, type StampForm } from '@/components/shell/stamp-glyph';
import { FOLLOW_UP_WORD } from './follow-up-labels';

const GLYPH: Record<FollowUpState, StampForm> = {
  not_followed_up: 'dotted_box',
  referral_pending: 'dashed_ring',
  followed_up: 'checked_ring',
  unreachable: 'struck_ring',
};

/**
 * What has happened is in the Module's cover colour; what has not, or could not, is in ink.
 * Never green, which means evacuated, and never red (DESIGN.md, Follow-up Stamp).
 */
const COLOUR: Record<FollowUpState, string> = {
  not_followed_up: 'text-ink',
  referral_pending: 'text-haze',
  followed_up: 'text-haze',
  unreachable: 'text-ink',
};

/** The outline that tells each state apart in greyscale. */
const OUTLINE: Record<FollowUpState, string> = {
  not_followed_up: 'rounded-[3px] border-dotted',
  referral_pending: 'rounded-[8px] border-dashed bg-card',
  followed_up: 'rounded-[8px] bg-card',
  unreachable: 'rounded-[8px] bg-card',
};

/** A state's glyph: the same on the stamp and beside its count. */
export const FollowUpGlyph = ({ state }: { state: FollowUpState }) => (
  <StampGlyph form={GLYPH[state]} className={COLOUR[state]} />
);

/**
 * DESIGN.md's Follow-up Stamp: where following one Person up stands in this episode, and the
 * button that records the next follow-up (#47). What dates it stands in the column beside it.
 */
export function FollowUpStamp({
  state,
  of,
  onPress,
}: {
  state: FollowUpState;
  of: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-haspopup="dialog"
      // Without brackets, so that it still holds the words on the stamp (9GotStory/care-map#273).
      aria-label={`บันทึกการติดตามของ${of} ตอนนี้: ${FOLLOW_UP_WORD[state]}`}
      // Above the row's own link to the person page.
      className={`group relative z-10 flex min-h-11 w-full cursor-pointer items-center gap-2 border-[1.5px] border-current px-[9px] py-1 text-left leading-[1.3] font-bold sm:w-[188px] ${COLOUR[state]} ${OUTLINE[state]} ${focusRing}`}
    >
      <FollowUpGlyph state={state} />
      <span className="min-w-0 flex-1">{FOLLOW_UP_WORD[state]}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4 shrink-0 text-faint group-hover:text-ink"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10.5 2.5l3 3L6 13H3v-3z" />
      </svg>
    </button>
  );
}
