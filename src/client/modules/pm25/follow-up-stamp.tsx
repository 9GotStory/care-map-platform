import type { FollowUpState } from '@shared/schemas/pm25-follow-up';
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
 * DESIGN.md's Follow-up Stamp: where following one Person up stands in this episode. Not a
 * button until a follow-up can be recorded from it (#47), so it carries no pencil and no hover,
 * and on a phone card it is only as wide as its words.
 */
export function FollowUpStamp({ state, of }: { state: FollowUpState; of: string }) {
  return (
    <span
      role="img"
      aria-label={`การติดตามของ${of}: ${FOLLOW_UP_WORD[state]}`}
      className={`inline-flex min-h-9 items-center gap-2 border-[1.5px] border-current px-[9px] py-1 leading-[1.3] font-bold whitespace-nowrap lg:w-[164px] ${COLOUR[state]} ${OUTLINE[state]}`}
    >
      <FollowUpGlyph state={state} />
      {FOLLOW_UP_WORD[state]}
    </span>
  );
}
