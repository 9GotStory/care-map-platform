import type {
  CalculatedPriority,
  PriorityLevel,
  PriorityOverrideView,
} from '@shared/schemas/evacuation-priority';
import type { ReactNode } from 'react';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { useOrganizationText } from '@/features/session/district-health-office';
import {
  calculatedText,
  NOT_CALCULABLE,
  overriddenBy,
  PRIORITY_GAP,
  PRIORITY_WORD,
} from './priority-labels';

/** How many of the three bars each level fills, and in what (DESIGN.md, Priority Mark). */
const MARK: Record<PriorityLevel, { filled: number; bar: string; word: string }> = {
  high: { filled: 3, bar: 'bg-crit', word: 'font-bold text-crit' },
  mid: { filled: 2, bar: 'bg-ink', word: 'font-bold text-ink' },
  low: { filled: 1, bar: 'bg-mute', word: 'font-semibold text-mute' },
};
const BAR_HEIGHTS = ['h-[7px]', 'h-[11px]', 'h-[15px]'];

/** The three bars alone, which the word beside them says. */
export function PriorityBars({ level }: { level: PriorityLevel }) {
  const { filled, bar } = MARK[level];
  return (
    <span aria-hidden="true" className="inline-flex items-end gap-0.5">
      {BAR_HEIGHTS.map((height, index) => (
        <i key={height} className={`w-1 ${height} ${index < filled ? bar : 'bg-bar-empty'}`} />
      ))}
    </span>
  );
}

/** DESIGN.md's Priority Mark: three ascending bars, then the Thai word. Only ever of a level there is. */
export const PriorityMark = ({ level }: { level: PriorityLevel }) => (
  <span className={`inline-flex items-center gap-2 whitespace-nowrap ${MARK[level].word}`}>
    <PriorityBars level={level} />
    {PRIORITY_WORD[level]}
  </span>
);

/**
 * A person's Evacuation Priority as the list shows it: the level in force, with an override's
 * maker and the calculated value beneath it; and a priority it cannot work out, with each
 * reason, never drawn as low.
 */
export function PriorityCell({
  priority,
  override,
  children,
}: {
  priority: CalculatedPriority;
  override: PriorityOverrideView | null;
  /** What may be done about it, under it. */
  children?: ReactNode;
}) {
  const organizationText = useOrganizationText();
  return (
    <div className="space-y-0.5">
      {override ? (
        <>
          <PriorityMark level={override.level} />
          {/* The calculated value kept whole, and the "·" with what it follows: it breaks after it. */}
          <span className="block text-label text-mute">
            {overriddenBy(override, organizationText)}&nbsp;·{' '}
            <span className="whitespace-nowrap">{calculatedText(priority)}</span>
          </span>
        </>
      ) : priority.state === 'calculated' ? (
        <PriorityMark level={priority.level} />
      ) : (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {/* No bars and no word: what cannot be worked out is never drawn as low (DESIGN.md, Priority Mark). */}
          <DataQualityTag>{NOT_CALCULABLE}</DataQualityTag>{' '}
          {priority.reasons.map((reason) => (
            <span key={reason} className="text-sm whitespace-nowrap">
              <NotRecorded>{PRIORITY_GAP[reason]}</NotRecorded>
            </span>
          ))}
        </span>
      )}
      {children}
    </div>
  );
}
