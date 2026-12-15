import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Pager } from '@/components/shell/pager';
import { smallLinkClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { usePageInAddress } from '@/lib/use-page-in-address';
import type { ItemOutcome } from '@shared/schemas/work-queues';
import { ItemReview } from './item-review';
import { DWELLINGS_KEY, PEOPLE_KEY, PERSON_KEY } from './people-queries';
import { useReviewAddress, type ReviewAddress } from './review-address';
import { ClearFilters, ReviewFilters } from './review-filters';
import { ReviewList } from './review-list';
import { reviewPageQueryOptions } from './review-queries';
import { queueCountsQueryOptions } from './work-queue-queries';

const DECIDED: Record<ItemOutcome, string> = {
  confirmed: 'ยืนยันตามเดิมแล้ว',
  corrected: 'แก้ไขข้อมูลบ้านแล้ว',
};

/**
 * The Data Quality Review queue (Spec #4 stories 2, 5–16; #55): the items to decide, one
 * after another. An open item stands beside the list on a desktop and in its place on a
 * phone; deciding it opens the one that followed it.
 */
export function ReviewQueue() {
  const address = useReviewAddress();
  const { selected } = address;
  const [page, setPage] = usePageInAddress({ replace: true });
  const asked = reviewPageQueryOptions(address.query);
  const list = useQuery({
    ...asked,
    placeholderData: (before, query) =>
      query?.queryKey[3] === asked.queryKey[3] ? before : undefined,
  });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState<{ key: number; text: string } | null>(null);

  const rows = useRef<HTMLUListElement>(null);
  const position = (list.data?.items ?? []).findIndex((item) => item.handle === selected);
  // The row last open: the keyboard returns to it when its item is closed.
  const cameFrom = useRef<number | null>(null);
  useEffect(() => {
    const row = () => rows.current?.querySelectorAll('a')[cameFrom.current ?? position];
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

  /** Opens the item that now stands where the open one stood; back to the list when none is left. */
  const openNext = async () => {
    const read = await list.refetch();
    const left = read.isError ? [] : (read.data?.items ?? []);
    const next = left[position] ?? left[0];
    void navigate(address.addressOf(next?.handle), { replace: true });
  };
  const onDecided = async (outcome: ItemOutcome, about: string) => {
    await Promise.all(
      [queueCountsQueryOptions.queryKey, PEOPLE_KEY, PERSON_KEY, DWELLINGS_KEY].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
    await openNext();
    setSaved({ key: Date.now(), text: `${DECIDED[outcome]}: ${about}` });
  };

  const notice = saved && <SavedNotice key={saved.key}>{saved.text}</SavedNotice>;
  const isOpen = selected !== '';
  return (
    <div className="space-y-3">
      <div className={isOpen ? 'max-lg:hidden' : undefined}>
        <ReviewFilters address={address} />
      </div>
      {!isOpen && notice}
      <div
        className={
          isOpen ? 'grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start' : undefined
        }
      >
        <div
          className={`space-y-3 ${
            isOpen
              ? 'relative max-lg:hidden lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto'
              : ''
          }`}
        >
          <RereadPage
            query={list}
            title="โหลดรายการทบทวนไม่สำเร็จ"
            refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ทำงานของ สสอ.' }}
            outdated={(readAt) => `รายการนี้อ่านเมื่อ ${readAt} อาจมีรายการที่ตัดสินไปแล้ว`}
          >
            {({ items, hasMore }) => (
              <>
                {items.length === 0 ? (
                  <NothingListed address={address} />
                ) : (
                  <ReviewList
                    ref={rows}
                    items={items}
                    address={address}
                    onOpen={() => setSaved(null)}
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
            <ItemReview
              key={selected}
              handle={selected}
              path={address.addressOf(selected)}
              takesFocus={saved === null}
              onDecided={onDecided}
              onNext={openNext}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** An empty list, said so that a filter never reads as a queue worked through. */
function NothingListed({ address }: { address: ReviewAddress }) {
  const { state, page } = address.query;
  const [what, why] = address.filtered
    ? ['ไม่มีรายการที่ตรงกับตัวกรอง', 'อาจยังมีรายการอื่นที่ตัวกรองซ่อนไว้']
    : page > 1
      ? ['หน้านี้ไม่มีรายการแล้ว', 'กลับไปหน้าก่อนเพื่อดูรายการที่เหลือ']
      : state === 'open'
        ? ['ไม่มีรายการที่รอตัดสิน', 'เมื่อพบข้อมูลที่ขัดกัน รายการจะปรากฏที่นี่']
        : ['ยังไม่มีรายการที่ตัดสินแล้ว', 'รายการที่ยืนยันหรือแก้ไขแล้วจะปรากฏที่นี่'];
  return (
    <div className="max-w-xl rounded-xl border border-line bg-card p-6">
      <p className="font-semibold">{what}</p>
      <p className="mt-1 text-sm text-mute">{why}</p>
      {address.filtered && <ClearFilters address={address} />}
    </div>
  );
}
