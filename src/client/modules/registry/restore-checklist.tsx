import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { addressLine } from './address-line';
import { RESTORE_REFUSAL } from './death-labels';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import { restoreItem, usePersonChange, type RestorableItem } from './people-queries';

/** The items in the order they are checked: where they live, then why and by whom they are cared for. */
const ORDER = ['residence', 'membership', 'responsible_unit', 'supporting_unit'] as const;

/** What each item is, what it says, and the words that restore it. */
function wordsOf(item: RestorableItem): { what: string; value: string; restore: string } {
  switch (item.kind) {
    case 'residence':
      return { what: 'ที่อยู่อาศัย', value: addressLine(item.address), restore: 'คืนที่อยู่' };
    case 'membership':
      return {
        what: 'กลุ่มเปราะบาง',
        value: DEPENDENCY_LEVEL_LABEL[item.vulnerabilityGroup],
        restore: 'คืนกลุ่ม',
      };
    case 'responsible_unit':
      return {
        what: 'หน่วยบริการหลักที่รับผิดชอบ',
        value: item.unit.name,
        restore: 'คืนหน่วย',
      };
    case 'supporting_unit':
      return { what: 'หน่วยบริการร่วมดูแล', value: item.unit.name, restore: 'คืนหน่วยร่วมดูแล' };
  }
}

/**
 * What a mistaken death ended, for the office to check and restore one item at a time (#1
 * story 114; BEH-067). Nothing here is restored without its own press. It stays until every
 * item is settled, and once more to say so to whoever settled the last one.
 */
export function RestoreChecklist({
  handle,
  checklist,
}: {
  handle: string;
  checklist: readonly RestorableItem[];
}) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [restoredHere, setRestoredHere] = useState(false);
  const waits = checklist.some(({ state }) => state === 'to_confirm');
  if (!waits && !restoredHere) return null;
  const items = ORDER.flatMap((kind) => checklist.filter((item) => item.kind === kind));
  return (
    <section
      aria-labelledby={titleId}
      className="space-y-2 rounded-xl border border-line bg-card p-4"
    >
      <h2
        id={titleId}
        ref={title}
        tabIndex={-1}
        className="rounded-[4px] text-title font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
      >
        ข้อมูลที่สิ้นสุดเพราะบันทึกผิด
      </h2>
      <p role="status" className="text-sm text-pretty text-mute">
        {waits ? 'ตรวจว่ายังเป็นจริงก่อนคืน แต่ละรายการนับต่อจากเดิม' : 'ตรวจครบทุกรายการแล้ว'}
      </p>
      <ul className="divide-y divide-rule">
        {items.map((item) => (
          <ChecklistItem
            key={`${item.kind}-${wordsOf(item).value}`}
            handle={handle}
            item={item}
            onRestored={() => {
              setRestoredHere(true);
              // The button pressed is gone: the keyboard stays with the list.
              title.current?.focus();
            }}
          />
        ))}
      </ul>
      {checklist.some(({ kind, state }) => kind === 'residence' && state === 'to_confirm') && (
        <p className="flex flex-wrap items-center gap-x-1.5 border-t border-rule pt-2 text-sm">
          ถ้าย้ายบ้านไปแล้ว
          <Link to={`/person/relocation#${handle}`} className={smallLinkClass}>
            บันทึกที่อยู่ใหม่
          </Link>
          แทนการคืน
        </p>
      )}
    </section>
  );
}

function ChecklistItem({
  handle,
  item,
  onRestored,
}: {
  handle: string;
  item: RestorableItem;
  onRestored: () => void;
}) {
  const id = useId();
  const { what, value, restore } = wordsOf(item);
  const restoring = usePersonChange(
    handle,
    (restored: RestorableItem) => restoreItem(handle, restored),
    onRestored,
  );
  return (
    <li className="space-y-2 py-2">
      <div className="flex items-center justify-between gap-3">
        <p id={id} className="min-w-0 break-words tabular-nums">
          <span className="block text-sm text-mute">{what}</span> {value}
        </p>
        {item.state === 'settled' ? (
          <span className="shrink-0 text-sm text-mute">เรียบร้อยแล้ว</span>
        ) : (
          <SaveButton
            label={restore}
            saving={restoring.isPending}
            describedBy={id}
            onPress={() => restoring.mutate(item)}
            className={`${secondaryButtonClass} shrink-0`}
          />
        )}
      </div>
      {restoring.isError && (
        <SaveFailure
          failure={restoring.error}
          reasons={RESTORE_REFUSAL}
          whenNotSaved="โหลดหน้านี้ใหม่เพื่อดูรายการล่าสุด"
          whenUnsure="โหลดหน้านี้ใหม่เพื่อดูว่าคืนแล้วหรือยัง ก่อนลองอีกครั้ง"
        />
      )}
    </li>
  );
}
