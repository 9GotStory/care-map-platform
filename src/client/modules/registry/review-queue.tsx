import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { itemTypeName } from '@/lib/review-labels';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { ItemReview } from './item-review';
import { aboutWhom, placeText } from './item-text';
import { RowLink, RowStanding } from './queue-rows';
import { useReviewAddress } from './review-address';
import { reviewLists } from './review-queries';
import { WorkQueue } from './work-queue';

const WORDS = {
  list: { open: 'รายการที่รอตัดสิน', resolved: 'รายการที่ตัดสินแล้ว' },
  unread: 'โหลดรายการทบทวนไม่สำเร็จ',
  empty: {
    open: ['ไม่มีรายการที่รอตัดสิน', 'เมื่อพบข้อมูลที่ขัดกัน รายการจะปรากฏที่นี่'],
    resolved: ['ยังไม่มีรายการที่ตัดสินแล้ว', 'รายการที่ยืนยันหรือแก้ไขแล้วจะปรากฏที่นี่'],
  },
} as const;

/** The Data Quality Review queue (Spec #4 stories 2, 5–16; #55). */
export function ReviewQueue() {
  const address = useReviewAddress();
  return (
    <WorkQueue
      address={address}
      lists={reviewLists}
      words={WORDS}
      columns="@3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.1fr)]"
      row={(item, opening) => {
        const { subject } = item;
        return (
          <>
            <div className="min-w-0">
              <RowLink {...opening}>
                {aboutWhom(subject.kind, subject.firstPerson, subject.othersCount)}
              </RowLink>
              <p className="text-sm break-words text-mute">
                {placeText(subject) ?? <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>}
              </p>
            </div>
            <p className="text-sm text-pretty @3xl:text-body">{itemTypeName(itemTypeKey(item))}</p>
            <RowStanding item={item} />
          </>
        );
      }}
    >
      {(opened) => <ItemReview {...opened} />}
    </WorkQueue>
  );
}
