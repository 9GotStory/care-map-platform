import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ClearFilters } from '@/components/shell/filter-controls';
import { Pager } from '@/components/shell/pager';
import { smallLinkClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { usePageInAddress } from '@/lib/use-page-in-address';
import type { ItemState } from '@shared/schemas/work-queues';
import { DWELLINGS_KEY, PEOPLE_KEY, PERSON_KEY } from './people-queries';
import { itemAfter, sameList, type QueueLists, type QueuePage } from './queue-lists';
import { QueueRows, type QueueItem, type RowOpening } from './queue-rows';
import type { ReviewAddress } from './review-address';
import { ReviewFilters } from './review-filters';
import { queueCountsQueryOptions } from './work-queue-queries';

/** What opening an item gives its view. */
export interface OpenedItem {
  handle: string;
  /** The address of this item, for the way back from a Person's page. */
  path: string;
  /** Whether opening it moves the keyboard to it: not when a saved decision is being said. */
  takesFocus: boolean;
  /** Says what was decided, and opens the item that followed. */
  onDecided: (said: string) => Promise<void>;
  onNext: () => Promise<void>;
}

/** What a queue calls its list, and says of it when there is none. */
interface QueueWords {
  /** What its two lists are chosen by, where not every item of the second was decided. */
  states?: Record<ItemState, string>;
  list: Record<ItemState, string>;
  unread: string;
  empty: Record<ItemState, readonly [what: string, why: string]>;
}

/**
 * A queue of items to decide one after another, whichever queue it is (Spec #4 stories 2,
 * 5–16): the filters, the list, and the open item beside the list on a desktop and in its
 * place on a phone. Deciding an item opens the one that followed it.
 */
export function WorkQueue<Item extends QueueItem>({
  address,
  lists,
  words,
  wide = false,
  columns,
  row,
  children,
}: {
  address: ReviewAddress;
  lists: QueueLists<Item>;
  words: QueueWords;
  /** Whether an open item needs the whole width, and so always takes the list's place. */
  wide?: boolean;
  columns: string;
  row: (item: Item, opening: RowOpening) => ReactNode;
  /** The view of the open item. */
  children: (opened: OpenedItem) => ReactNode;
}) {
  const { selected } = address;
  const [page, setPage] = usePageInAddress({ replace: true });
  const asked = lists.page(address.query);
  const list = useQuery({
    ...asked,
    placeholderData: (before, query) =>
      query && sameList(query.queryKey, asked.queryKey) ? before : undefined,
  });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState<{ key: number; text: string } | null>(null);

  const rows = useRef<HTMLUListElement>(null);
  const listed = list.data?.items.findIndex((item) => item.handle === selected) ?? -1;
  // Opened from a list read before this one: the server says which row it is.
  const place = useQuery({
    ...lists.place(selected, address.query),
    enabled: selected !== '' && list.isSuccess && !list.isPlaceholderData && listed === -1,
  });
  const placed = place.data?.listed && place.data.page === page ? place.data.index : -1;
  const position = listed === -1 ? placed : listed;
  // The row last open: the keyboard returns to it when its item is closed.
  const cameFrom = useRef<number | null>(null);
  useEffect(() => {
    const row = () => rows.current?.children[cameFrom.current ?? position]?.querySelector('a');
    if (selected !== '') {
      if (position === -1) return;
      cameFrom.current = position;
      // The list scrolls within its own column, and starts where the open row is.
      const [column, item] = [rows.current?.parentElement, row()?.closest('li')];
      if (column && item) column.scrollTop = item.offsetTop - column.clientHeight / 3;
    } else if (cameFrom.current !== null) {
      if (saved === null) row()?.focus();
      cameFrom.current = null;
    }
  }, [selected, position, saved]);

  /** Opens the item that followed the open one; back to the list when none is left or it cannot be read. */
  const openNext = async () => {
    const next = await itemAfter(queryClient, lists, selected, address.query).catch(async () => {
      await list.refetch();
      return null;
    });
    void navigate(address.addressOf(next?.handle, next?.page), { replace: true });
  };
  const onDecided = async (said: string) => {
    await Promise.all(
      [queueCountsQueryOptions.queryKey, PEOPLE_KEY, PERSON_KEY, DWELLINGS_KEY].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
    await openNext();
    setSaved((before) => ({ key: (before?.key ?? 0) + 1, text: said }));
  };

  const notice = saved && (
    <SavedNotice key={saved.key}>
      <span className="min-w-0 flex-1 text-pretty break-words">{saved.text}</span>
    </SavedNotice>
  );
  const listedButton = useRef<HTMLButtonElement>(null);
  // The button pressed leaves with the filters, so the keyboard goes to what stays.
  const clearFilters = () => {
    address.choose({ type: '', subdistrict: '', village: '', unit: '' });
    listedButton.current?.focus();
  };
  const isOpen = selected !== '';
  // Kept while hidden: it holds the row that the keyboard returns to.
  const hidden = isOpen && wide;
  const beside = isOpen && !wide;
  return (
    <div className="space-y-3">
      <div hidden={hidden} className={isOpen ? 'max-lg:hidden' : undefined}>
        <ReviewFilters
          address={address}
          states={words.states}
          listedRef={listedButton}
          onClear={clearFilters}
        />
      </div>
      <p role="status" className="sr-only">
        {list.isSuccess && !list.isPlaceholderData && listedText(list.data)}
      </p>
      {!isOpen && notice}
      <div
        className={
          beside ? 'grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start' : undefined
        }
      >
        <div
          hidden={hidden}
          className={`space-y-3 ${
            beside
              ? 'relative max-lg:hidden lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto'
              : ''
          }`}
        >
          <RereadPage
            query={list}
            title={words.unread}
            refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ทำงานของ สสอ.' }}
            outdated={(readAt) => `รายการนี้อ่านเมื่อ ${readAt} อาจมีรายการที่ตัดสินไปแล้ว`}
          >
            {({ items, hasMore }) => (
              <>
                {items.length === 0 ? (
                  <NothingListed address={address} empty={words.empty} onClear={clearFilters} />
                ) : (
                  <QueueRows
                    ref={rows}
                    label={words.list[address.query.state]}
                    items={items}
                    openIndex={position}
                    address={address}
                    onOpen={() => setSaved(null)}
                    columns={columns}
                    row={row}
                  />
                )}
                <Pager
                  page={page}
                  hasMore={hasMore}
                  turning={list.isPlaceholderData}
                  turnTo={setPage}
                />
              </>
            )}
          </RereadPage>
        </div>
        {isOpen && (
          <div className="min-w-0 space-y-3">
            <Link
              to={address.addressOf()}
              onClick={() => setSaved(null)}
              className={smallLinkClass}
            >
              <span aria-hidden="true">‹&nbsp;</span>กลับไปที่รายการ
            </Link>
            {notice}
            <Fragment key={selected}>
              {children({
                handle: selected,
                path: address.addressOf(selected),
                takesFocus: saved === null,
                onDecided,
                onNext: openNext,
              })}
            </Fragment>
          </div>
        )}
      </div>
    </div>
  );
}

/** How many a choice lists, for whoever does not see the list change. */
const listedText = ({ items, hasMore }: QueuePage<unknown>) =>
  items.length === 0
    ? 'ไม่มีรายการในหน้านี้'
    : `แสดง ${items.length} รายการ${hasMore ? ' และมีหน้าถัดไป' : ''}`;

/** An empty list, said so that a filter never reads as a queue worked through. */
function NothingListed({
  address,
  empty,
  onClear,
}: {
  address: ReviewAddress;
  empty: QueueWords['empty'];
  onClear: () => void;
}) {
  const { state, page } = address.query;
  const [what, why] =
    page > 1
      ? ['หน้านี้ไม่มีรายการแล้ว', 'กลับไปหน้าก่อนเพื่อดูรายการที่เหลือ']
      : address.filtered
        ? ['ไม่มีรายการที่ตรงกับตัวกรอง', 'อาจยังมีรายการอื่นที่ตัวกรองซ่อนไว้']
        : empty[state];
  return (
    <div className="max-w-xl rounded-xl border border-line bg-card p-6">
      <p className="font-semibold">{what}</p>
      <p className="mt-1 text-sm text-mute">{why}</p>
      {address.filtered && <ClearFilters onClear={onClear} />}
    </div>
  );
}
