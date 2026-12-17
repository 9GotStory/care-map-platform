import { Link } from 'react-router';
import { smallLinkClass } from '@/components/shell/page-style';
import { RESTORE_REFUSAL } from './death-labels';
import { FactChecklist } from './fact-checklist';
import { restoreItem, type RestorableItem } from './people-queries';

/** The items in the order they are checked: where they live, then why and by whom they are cared for. */
const ORDER: Record<RestorableItem['kind'], number> = {
  residence: 1,
  membership: 2,
  responsible_unit: 3,
  supporting_unit: 4,
};

/**
 * What a mistaken death ended, for the office to check and restore one item at a time (#1
 * story 114; BEH-067). Nothing here is restored without its own press.
 */
export function RestoreChecklist({
  handle,
  checklist,
}: {
  handle: string;
  checklist: readonly RestorableItem[];
}) {
  return (
    <FactChecklist
      handle={handle}
      title="ข้อมูลที่สิ้นสุดเพราะบันทึกผิด"
      instruction="ตรวจว่ายังเป็นจริงก่อนคืน แต่ละรายการนับต่อจากเดิม"
      items={[...checklist].sort((a, b) => ORDER[a.kind] - ORDER[b.kind])}
      isSettled={({ state }) => state === 'settled'}
      actionOf={{
        residence: 'คืนที่อยู่',
        membership: 'คืนกลุ่ม',
        responsible_unit: 'คืนหน่วย',
        supporting_unit: 'คืนหน่วยร่วมดูแล',
      }}
      settle={(item) => restoreItem(handle, item)}
      reasons={RESTORE_REFUSAL}
      whenUnsure={() => 'โหลดหน้านี้ใหม่เพื่อดูว่าคืนแล้วหรือยัง ก่อนลองอีกครั้ง'}
    >
      {checklist.some(({ kind, state }) => kind === 'residence' && state === 'to_confirm') && (
        <p className="flex flex-wrap items-center gap-x-1.5 border-t border-rule pt-2 text-sm">
          ถ้าย้ายบ้านไปแล้ว
          <Link to={`/person/relocation#${handle}`} className={smallLinkClass}>
            บันทึกที่อยู่ใหม่
          </Link>
          แทนการคืน
        </p>
      )}
    </FactChecklist>
  );
}
