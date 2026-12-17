import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { FactChecklist } from './fact-checklist';
import { endItem, PEOPLE_KEY, type MovedOutView } from './people-queries';
import { savedState } from './saved-state';
import { END_REFUSAL } from './status-labels';

/**
 * What should end for someone who moved out (#22; #1 story 115), in the order the server gives:
 * nothing ends without its own press, and each ends from the day they left. The unit
 * responsible comes last, for its staff can open the page no longer once it ends.
 */
export function MovedOutChecklist({
  handle,
  movedOut: { checklist, endsYourAccess },
}: {
  handle: string;
  movedOut: MovedOutView;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <FactChecklist
      handle={handle}
      title="ข้อมูลที่ควรสิ้นสุดเมื่อย้ายออก"
      instruction="กดเฉพาะรายการที่สิ้นสุดจริง แต่ละรายการสิ้นสุดตั้งแต่วันที่ย้ายออก"
      items={checklist}
      actionOf={{
        membership: 'สิ้นสุดกลุ่ม',
        residence: 'สิ้นสุดที่อยู่',
        supporting_unit: 'สิ้นสุดหน่วยร่วมดูแล',
        responsible_unit: 'สิ้นสุดหน่วย',
      }}
      noteOf={({ kind }) =>
        kind === 'responsible_unit' && endsYourAccess
          ? `หลังสิ้นสุดหน่วย คุณจะเปิดหน้าบุคคลนี้ไม่ได้อีก${checklist.length > 1 ? ' ทำรายการอื่นให้ครบก่อน' : ''}`
          : undefined
      }
      settle={(item) => endItem(handle, item)}
      leave={({ kind }) => {
        if (kind !== 'responsible_unit' || !endsYourAccess) return false;
        // For a list read afresh: one kept from before would still name them.
        queryClient.removeQueries({ queryKey: PEOPLE_KEY });
        void navigate('/people', { replace: true, state: savedState({ kind: 'careEnded' }) });
        return true;
      }}
      reasons={END_REFUSAL}
      whenUnsure="โหลดหน้านี้ใหม่เพื่อดูว่าสิ้นสุดแล้วหรือยัง ก่อนลองอีกครั้ง"
    />
  );
}
