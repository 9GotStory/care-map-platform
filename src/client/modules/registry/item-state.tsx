import type { ItemState } from '@shared/schemas/work-queues';

const STATE_WORD: Record<ItemState, string> = { open: 'เปิดอยู่', resolved: 'ตัดสินแล้ว' };

/**
 * Where an item stands: a drawn mark and a word in a solid ink outline, so it never reads
 * as a Person's own flag, which is violet (Spec #4; DESIGN.md, Third Language Rule). Dashed
 * is left for an item that waits for a unit (#57; Dashed Means Pending).
 */
export function ItemStateMark({ state }: { state: ItemState }) {
  return (
    <span className="inline-flex h-[22px] items-center gap-1 rounded-[4px] border-[1.5px] border-ink bg-card px-1.5 text-label font-semibold whitespace-nowrap text-ink">
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {state === 'open' ? <circle cx="8" cy="8" r="5.5" /> : <path d="m3 8.5 3.5 3.5 6.5-8" />}
      </svg>
      {STATE_WORD[state]}
    </span>
  );
}
