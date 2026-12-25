import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router';
import { focusRing } from '@/components/shell/form-controls';
import { thaiDateOfInstant } from '@/lib/thai-date';
import type { ItemState } from '@shared/schemas/work-queues';
import { ItemStateMark } from './item-state';
import { ITEM_OUTCOME_WORD, settledText, waitedText, type AnyOutcome } from './item-text';
import type { ReviewAddress } from './review-address';

/** What every queue says of an item it lists: where it stands, and since when. */
export interface QueueItem {
  handle: string;
  state: ItemState;
  openedAt: string;
  waitedDays: number | null;
  decided: { outcome: AnyOutcome; at: string } | null;
}

/** How a row is opened, for its `RowLink`. */
export interface RowOpening {
  to: string;
  /** Whether its item is the open one. */
  open: boolean;
  onOpen: () => void;
}

/**
 * A queue's items, one row each, dense on a desktop and cards on a phone; beside an open
 * item the same rows stack in a narrow column. The whole row opens its item.
 */
export function QueueRows<Item extends QueueItem>({
  ref,
  label,
  items,
  openIndex,
  address,
  onOpen,
  columns,
  row,
}: {
  ref: Ref<HTMLUListElement>;
  label: string;
  items: readonly Item[];
  /** Which row is open, or -1. */
  openIndex: number;
  address: ReviewAddress;
  onOpen: () => void;
  /** How a row's cells share its width on a desktop, as a grid template. */
  columns: string;
  /** What one row says, its `RowLink` among it. */
  row: (item: Item, opening: RowOpening) => ReactNode;
}) {
  return (
    <ul
      ref={ref}
      aria-label={label}
      className="@container tabular-nums max-sm:space-y-2.5 sm:divide-y sm:divide-rule sm:rounded-xl sm:border sm:border-line sm:bg-card"
    >
      {items.map((item, index) => (
        <li
          key={item.handle}
          className={`relative max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card sm:first:rounded-t-xl sm:last:rounded-b-xl ${
            // The open row reads without colour: a ring all round it, and a bolder name.
            index === openIndex ? 'bg-soft ring-2 ring-registry ring-inset' : 'hover:bg-row-hover'
          }`}
        >
          <div
            className={`grid gap-x-4 gap-y-1 px-3.5 py-3 @3xl:items-center @3xl:px-4 @3xl:py-[9px] ${columns}`}
          >
            {row(item, { to: address.addressOf(item.handle), open: index === openIndex, onOpen })}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Opens the row's item from anywhere on the row. */
export function RowLink({
  to,
  open,
  onOpen,
  label,
  children,
}: RowOpening & {
  /** Its whole name, where the row shows only part of it here. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      onClick={onOpen}
      aria-label={label}
      aria-current={open ? 'true' : undefined}
      className={`rounded-[4px] break-words text-ink after:absolute after:inset-0 after:rounded-xl hover:underline max-sm:text-title ${open ? 'font-bold' : 'font-semibold'} ${focusRing}`}
    >
      {children}
    </Link>
  );
}

/** Whether an item waits and for how long, or how and when it was decided. */
export function RowStanding({ item }: { item: QueueItem }) {
  const settled = item.decided && settledText(item.decided.outcome);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
      <ItemStateMark state={item.state} word={settled?.state} />{' '}
      {item.decided && <span>{ITEM_OUTCOME_WORD[item.decided.outcome]}</span>}
      {item.waitedDays !== null && <span>{waitedText(item.waitedDays)}</span>}{' '}
      <span className="text-mute">
        {settled ? `${settled.since} ` : (item.waitedDays ?? 0) > 0 ? 'ตั้งแต่ ' : ''}
        {thaiDateOfInstant(item.decided?.at ?? item.openedAt)}
      </span>
    </p>
  );
}
