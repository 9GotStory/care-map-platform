import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { duplicateListQuerySchema } from '@shared/schemas/work-queues';
import { duplicateLists, type ListedPair } from './duplicate-queries';
import { pairText, placeText } from './item-text';
import { PairReview } from './pair-review';
import { RowLink, RowStanding } from './queue-rows';
import { ResponsibleUnitText } from './responsible-unit-text';
import { useReviewAddress } from './review-address';
import { WorkQueue } from './work-queue';

const WORDS = {
  list: { open: 'คู่ที่รอตัดสิน', resolved: 'คู่ที่ตัดสินแล้ว' },
  unread: 'โหลดคู่ที่อาจซ้ำกันไม่สำเร็จ',
  empty: {
    open: ['ไม่มีคู่ที่รอตัดสิน', 'เมื่อพบสองคนที่อาจเป็นคนเดียวกัน คู่นั้นจะปรากฏที่นี่'],
    resolved: ['ยังไม่มีคู่ที่ตัดสินแล้ว', 'คู่ที่ตัดสินแล้วจะปรากฏที่นี่'],
  },
} as const;

/** The possible duplicates (Spec #4 stories 56–58; #60): each pair is compared and decided. */
export function DuplicateQueue() {
  const address = useReviewAddress(duplicateListQuerySchema);
  return (
    <WorkQueue
      address={address}
      lists={duplicateLists}
      words={WORDS}
      wide
      columns="@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)]"
      row={(pair, opening) => {
        const [first, second] = pair.people;
        return (
          <>
            {first && (
              <div className="min-w-0">
                <RowLink {...opening} label={pairText(pair.people)}>
                  {first.fullName}
                </RowLink>
                <WhereAndWhose person={first} />
              </div>
            )}
            {second && (
              // One above the other, a hairline tells where the second Person begins.
              <div className="min-w-0 @max-3xl:my-1 @max-3xl:border-t @max-3xl:border-rule @max-3xl:pt-2">
                <p className="font-semibold break-words max-sm:text-title">{second.fullName}</p>
                <WhereAndWhose person={second} />
              </div>
            )}
            <RowStanding item={pair} />
          </>
        );
      }}
    >
      {(opened) => <PairReview {...opened} />}
    </WorkQueue>
  );
}

/** What tells one of a pair from the other at a glance: where they live, and whose care they are in. */
function WhereAndWhose({ person }: { person: ListedPair['people'][number] }) {
  return (
    <>
      <p className="text-sm break-words text-mute">
        {placeText(person) ?? <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>}
      </p>
      <p className="text-sm break-words">
        <ResponsibleUnitText unit={person.responsibleUnit} />
      </p>
    </>
  );
}
