import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import { focusRing } from '@/components/shell/form-controls';
import type { ListedPerson } from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { useOrganizationText } from '@/features/session/district-health-office';
import { stampLine, STATUS_WORD } from './status-labels';
import { STATUS_COLOUR } from './status-style';

/** The outline that tells each status apart in greyscale (DESIGN.md, Status Stamp). */
const OUTLINE: Record<EvacuationStatus, string> = {
  not_contacted: 'rounded-[3px] border-dotted',
  awaiting: 'rounded-[8px] border-dashed bg-card',
  evacuated:
    'rounded-[8px] bg-card shadow-[inset_0_0_0_2px_#fff,inset_0_0_0_3px_rgba(31,90,70,.4)]',
  staying_in_place: 'rounded-[8px] bg-card [border-right-style:dotted]',
  unreachable: 'rounded-[8px] bg-card',
};

/**
 * DESIGN.md's Status Stamp: how far one person's evacuation has come, when that took effect
 * and who recorded it, and the button that records the next.
 */
export function StatusStamp({
  person: { fullName, evacuationStatus },
  readAt,
  onPress,
}: {
  person: ListedPerson;
  /** When the list was read: a status from another day says which. */
  readAt: string;
  onPress: () => void;
}) {
  const organizationText = useOrganizationText();
  const { status } = evacuationStatus;
  const word = STATUS_WORD[status];
  const line = stampLine(evacuationStatus, Date.parse(readAt), organizationText);
  return (
    <button
      type="button"
      onClick={onPress}
      aria-haspopup="dialog"
      aria-label={`อัปเดตสถานะของ ${fullName} ตอนนี้: ${word} ${line}`}
      title={line}
      // Above the row's own link to the person page.
      className={`group relative z-10 flex min-h-11 w-full cursor-pointer items-center gap-2 border-[1.5px] border-current px-[9px] py-[5px] text-left leading-[1.3] sm:w-[188px] ${STATUS_COLOUR[status]} ${OUTLINE[status]} ${focusRing}`}
    >
      <StatusGlyph status={status} />
      <span className="min-w-0 flex-1">
        <b className="block font-bold">{word}</b>{' '}
        <small
          className={`block truncate text-label font-medium text-mute ${evacuationStatus.recorded ? '' : 'italic'}`}
        >
          {line}
        </small>
      </span>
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
