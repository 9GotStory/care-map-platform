import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { transferListQuerySchema } from '@shared/schemas/work-queues';
import { ENDED, ITEM_STATE_WORD, placeText } from './item-text';
import { RowLink, RowStanding } from './queue-rows';
import { useReviewAddress } from './review-address';
import { transferLists } from './transfer-queries';
import { FromUnitToUnit, TransferReview } from './transfer-review';
import { WorkQueue } from './work-queue';

const WORDS = {
  states: { ...ITEM_STATE_WORD, resolved: ENDED },
  list: { open: 'คำขอที่รอตัดสิน', resolved: 'คำขอที่สิ้นสุดแล้ว' },
  unread: 'โหลดคำขอโอนไม่สำเร็จ',
  empty: {
    open: ['ไม่มีคำขอโอนที่รอตัดสิน', 'เมื่อหน่วยขอโอนความรับผิดชอบจากหน้าบุคคล คำขอจะปรากฏที่นี่'],
    resolved: ['ยังไม่มีคำขอโอนที่สิ้นสุดแล้ว', 'คำขอที่ตัดสินแล้ว ถอนแล้ว หรือถูกยกเลิก จะปรากฏที่นี่'],
  },
} as const;

/** The Transfer requests (Spec #4 stories 107–119; #59): the office approves or rejects each. */
export function TransferQueue() {
  const address = useReviewAddress(transferListQuerySchema);
  return (
    <WorkQueue
      address={address}
      lists={transferLists}
      words={WORDS}
      columns="@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)]"
      row={(request, opening) => (
        <>
          <div className="min-w-0">
            <RowLink {...opening}>{request.fullName}</RowLink>
            <p className="text-sm break-words text-mute">
              {placeText(request) ?? <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>}
            </p>
          </div>
          <p className="min-w-0 text-sm break-words">
            <FromUnitToUnit from={request.currentUnit} to={request.receivingUnit} />
          </p>
          <RowStanding item={request} />
        </>
      )}
    >
      {(opened) => <TransferReview {...opened} />}
    </WorkQueue>
  );
}
