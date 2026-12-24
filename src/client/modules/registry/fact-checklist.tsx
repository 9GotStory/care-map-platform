import { useId, useRef, useState, type ReactNode } from 'react';
import {
  focusRing,
  irreversibleButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import type { RefusalReasons } from '@/lib/failure-code';
import type { ErrorCode } from '@shared/schemas/error-code';
import { addressLine } from './address-line';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import { usePersonReread, type EndableItem, type RestorableItem } from './people-queries';
import { useRetriedSave } from './use-retried-save';

type Fact = EndableItem | RestorableItem;

/** What an item is told when it was settled already, perhaps by its own first try. */
const SETTLED_ALREADY: ReadonlySet<ErrorCode> = new Set([
  'NOTHING_TO_RESTORE',
  'NOTHING_TO_END',
  // Settling it may have closed the page to whoever did.
  'PERSON_NOT_FOUND',
]);

/** What each item is, and what it says. */
function factText(item: Fact): { what: string; value: string } {
  switch (item.kind) {
    case 'residence':
      return { what: 'ที่พักอาศัย', value: addressLine(item.address) };
    case 'membership':
      return { what: 'กลุ่มเปราะบาง', value: DEPENDENCY_LEVEL_LABEL[item.vulnerabilityGroup] };
    case 'responsible_unit':
      return { what: 'หน่วยบริการหลักที่รับผิดชอบ', value: item.unit.name };
    case 'supporting_unit':
      return { what: 'หน่วยบริการร่วมดูแล', value: item.unit.name };
  }
}

/**
 * Facts of one Person to settle one at a time, each by its own press and its own operation:
 * what a mistaken death ended (#21), or what should end for someone who moved out (#22). It
 * stays until every item is settled, and once more to say so to whoever settled the last one.
 */
export function FactChecklist<T extends Fact>({
  handle,
  title,
  instruction,
  items,
  isSettled = () => false,
  actionOf,
  noteOf,
  isFinal = () => false,
  settle,
  leave,
  reasons,
  whenUnsure,
  children,
}: {
  handle: string;
  title: string;
  instruction: string;
  items: readonly T[];
  /** Whether an item that stays on the list waits for nobody; one that is settled may also just go. */
  isSettled?: (item: T) => boolean;
  /** The words that settle an item. */
  actionOf: Record<T['kind'], string>;
  /** What to know before settling it. */
  noteOf?: (item: T) => string | undefined;
  /** Whether whoever settles it cannot take it back, which its button then shows (DESIGN.md). */
  isFinal?: (item: T) => boolean;
  settle: (item: T) => Promise<unknown>;
  /** Takes the reader away where settling the item closed the page to them, and says it did. */
  leave?: (item: T) => boolean;
  reasons: RefusalReasons;
  /** What to do about an item that may have been settled. */
  whenUnsure: (item: T) => string;
  children?: ReactNode;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const reread = usePersonReread(handle);
  const [settledHere, setSettledHere] = useState(false);
  const waits = items.some((item) => !isSettled(item));
  if (!waits && !settledHere) return null;
  const onSettled = async (item: T) => {
    if (leave?.(item)) return;
    await reread();
    setSettledHere(true);
    // The button pressed is gone: the keyboard stays with the list.
    heading.current?.focus();
  };
  return (
    <section
      aria-labelledby={titleId}
      className="space-y-2 rounded-xl border border-line bg-card p-4"
    >
      <h2
        id={titleId}
        ref={heading}
        tabIndex={-1}
        className={`rounded-[4px] text-title font-bold ${focusRing}`}
      >
        {title}
      </h2>
      <p role="status" className="text-sm text-pretty text-mute">
        {waits ? instruction : 'ตรวจครบทุกรายการแล้ว'}
      </p>
      {items.length > 0 && (
        <ul className="divide-y divide-rule">
          {items.map((item) => (
            <ChecklistItem
              key={`${item.kind}-${factText(item).value}`}
              item={item}
              settled={isSettled(item)}
              action={actionOf[item.kind as T['kind']]}
              note={noteOf?.(item)}
              final={isFinal(item)}
              settle={settle}
              onSettled={onSettled}
              reasons={reasons}
              whenUnsure={whenUnsure(item)}
            />
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}

function ChecklistItem<T extends Fact>({
  item,
  settled,
  action,
  note,
  final,
  settle,
  onSettled,
  reasons,
  whenUnsure,
}: {
  item: T;
  settled: boolean;
  action: string;
  note: string | undefined;
  final: boolean;
  settle: (item: T) => Promise<unknown>;
  onSettled: (item: T) => Promise<void>;
  reasons: RefusalReasons;
  whenUnsure: string;
}) {
  const id = useId();
  const { what, value } = factText(item);
  const settling = useRetriedSave({
    save: settle,
    savedAlready: SETTLED_ALREADY,
    onSaved: onSettled,
  });
  return (
    <li className="space-y-2 py-2">
      <div className="flex items-center justify-between gap-3">
        <div id={id} className="min-w-0 break-words tabular-nums">
          <p>
            <span className="block text-sm text-mute">{what}</span> {value}
          </p>
          {note && !settled && <p className="text-sm text-pretty">{note}</p>}
        </div>
        {settled ? (
          <span className="shrink-0 text-sm text-mute">เรียบร้อยแล้ว</span>
        ) : (
          <SaveButton
            label={action}
            saving={settling.isPending}
            describedBy={id}
            onPress={() => settling.mutate(item)}
            className={`${final ? irreversibleButtonClass : secondaryButtonClass} shrink-0`}
          />
        )}
      </div>
      {settling.failure && (
        <SaveFailure
          failure={settling.failure}
          reasons={reasons}
          whenNotSaved="โหลดหน้านี้ใหม่เพื่อดูรายการล่าสุด"
          whenUnsure={whenUnsure}
        />
      )}
    </li>
  );
}
