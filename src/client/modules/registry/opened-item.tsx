import { useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { reachedTitleClass } from '@/components/shell/page-style';
import { PageReadState } from '@/components/shell/page-read-state';
import { failureCode } from '@/lib/failure-code';
import { usePageRead } from '@/lib/use-page-read';
import type { ItemState } from '@shared/schemas/work-queues';
import { ItemStateMark } from './item-state';
import { ITEM_OUTCOME_WORD, waitedText, type AnyOutcome } from './item-text';
import { stampText, type Recorded } from './stamp-text';

/** Reads an item by its session handle, and says so when this session cannot open it. */
export function ReadItem<View, Key extends QueryKey>({
  query,
  children,
}: {
  query: UseQueryOptions<View, Error, View, Key>;
  children: (view: View, readAgain: () => Promise<void>) => ReactNode;
}) {
  const item = useQuery(query);
  const read = usePageRead(item);
  if (failureCode(read.failure) === 'ITEM_NOT_FOUND') {
    return (
      <div className="max-w-xl rounded-xl border border-line bg-card p-6">
        <p className="font-semibold">เปิดรายการนี้ไม่ได้</p>
        <p className="mt-1 text-sm text-mute">รายการเปิดได้จากคิวหรือหน้าบุคคลในการเข้าใช้ครั้งนี้เท่านั้น</p>
      </div>
    );
  }
  if (read.status !== 'ready' || item.data === undefined) {
    return <PageReadState read={read} title="โหลดรายการนี้ไม่สำเร็จ" />;
  }
  return children(item.data, async () => {
    await item.refetch();
  });
}

/** One item opened to be decided: who it is about, what it asks, where it stands, then its evidence. */
export function ItemView({
  about,
  asks,
  item,
  stands,
  raised,
  takesFocus,
  children,
}: {
  about: string;
  asks: string;
  item: {
    state: ItemState;
    waitedDays: number | null;
  };
  /** Where it stands, where the word for its state would say more than is so. */
  stands?: string;
  /** When it was raised and by what. */
  raised: string;
  takesFocus: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  // Once, as it opens: reading it again never moves the reader.
  const focusOnOpen = useRef(takesFocus);
  useEffect(() => {
    if (focusOnOpen.current) heading.current?.focus();
  }, []);
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4">
      <header className="space-y-1">
        <h2
          id={id}
          ref={heading}
          tabIndex={-1}
          className={`${reachedTitleClass} break-words tabular-nums`}
        >
          {about}
        </h2>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
          <span className="font-semibold">{asks}</span>{' '}
          <ItemStateMark state={item.state} word={stands} />{' '}
          {item.waitedDays !== null && (
            <span className="text-sm">{waitedText(item.waitedDays)}</span>
          )}
        </p>
        <p className="text-sm text-pretty text-mute tabular-nums">{raised}</p>
      </header>
      {children}
    </section>
  );
}

/**
 * How an item was decided, kept to read (Spec #4 story 12); first to whoever was deciding it
 * when a colleague did (story 18), with the way on to the next.
 */
export function Resolution({
  resolution,
  title = 'ผลการตัดสิน',
  why = `เหตุผล: ${resolution.reason}`,
  overtaken,
  overtakenBy = 'มีผู้อื่นตัดสินรายการนี้ไปก่อนแล้ว',
  onNext,
}: {
  resolution: { outcome: AnyOutcome; reason: string | null; decided: Recorded };
  title?: string;
  /** Why it ended so, where that is not a decision's reason. */
  why?: string;
  overtaken: boolean;
  /** What came first, where it may not have been a decision. */
  overtakenBy?: string;
  onNext: () => Promise<void>;
}) {
  const id = useId();
  return (
    <>
      {overtaken && (
        <FailureMessage
          tone="critical"
          what="ยังไม่ได้บันทึก"
          details={[overtakenBy, `${title}อยู่ด้านล่าง ไม่ต้องบันทึกซ้ำ`]}
        />
      )}
      <div
        role="group"
        aria-labelledby={id}
        className="space-y-1 rounded-xl border border-line bg-card p-4 tabular-nums"
      >
        <h3 id={id} className="text-label font-semibold text-mute">
          {title}
        </h3>
        <p className="text-title font-bold">{ITEM_OUTCOME_WORD[resolution.outcome]}</p>
        <p className="text-pretty break-words whitespace-pre-line">{why}</p>
        <p className="text-sm text-mute">{stampText(resolution.decided)}</p>
      </div>
      {overtaken && (
        <button type="button" onClick={() => void onNext()} className={secondaryButtonClass}>
          ไปรายการถัดไป
        </button>
      )}
    </>
  );
}
