import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { History } from '@/components/shell/history';
import { thaiDateOfInstant } from '@/lib/thai-date';
import { IssueAction, ReturnAction } from './equipment-actions';
import type { AfterForm } from './use-monitoring-forms';
import type { Equipment, IssuedItem, ReturnedItem } from './monitoring-queries';
import { ISSUING_CLOSED } from './pm25-labels';
import { useEnteredText } from './use-entered-text';

export const EQUIPMENT_TERM = 'อุปกรณ์ที่ให้บ้านยืม';

/**
 * Equipment lent to the Dwelling (#50; Spec #3 story 71): what is still out, then, collapsed,
 * what came back.
 */
export function EquipmentFacts({
  handle,
  equipment: { kinds, issuing, out, returned },
  enrolledAt,
  after,
}: {
  /** The Person's. */
  handle: string;
  equipment: Equipment;
  /** When the enrolment they are under now began, if they are under one. */
  enrolledAt: string | undefined;
  after: AfterForm;
}) {
  return (
    <>
      {out.length === 0 ? (
        <p>{returned.length === 0 ? 'ยังไม่มีบันทึกการให้ยืม' : 'คืนครบแล้ว'}</p>
      ) : (
        // Set apart from the action below, which is the house's and not the last item's.
        <ul aria-label={EQUIPMENT_TERM} className="space-y-2 pb-2">
          {out.map((item) => (
            <OutItem key={item.mark} handle={handle} item={item} after={after} />
          ))}
        </ul>
      )}
      {enrolledAt !== undefined &&
        (issuing.open ? (
          <IssueAction
            handle={handle}
            kinds={kinds}
            dwelling={issuing.dwelling}
            enrolledAt={enrolledAt}
            after={after}
          />
        ) : (
          <IssuingClosed because={issuing.because} />
        ))}
      <History label="อุปกรณ์ที่คืนแล้ว" count={returned.length}>
        {returned.map((item) => (
          <ReturnedEntry key={item.mark} item={item} />
        ))}
      </History>
    </>
  );
}

/** Why nothing can be issued to someone enrolled; that someone is not, the section says already. */
function IssuingClosed({
  because,
}: Pick<Extract<Equipment['issuing'], { open: false }>, 'because'>) {
  if (because === 'not_enrolled') return null;
  if (because === 'no_primary_residence') {
    return (
      <p>
        <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag> จึงให้ยืมอุปกรณ์ไม่ได้
      </p>
    );
  }
  return <p>{ISSUING_CLOSED[because]}</p>;
}

function OutItem({ handle, item, after }: { handle: string; item: IssuedItem; after: AfterForm }) {
  const enteredText = useEnteredText();
  return (
    <li className="space-y-0.5 break-words">
      <p>
        <strong className="font-bold">{item.label}</strong> ให้ยืมตั้งแต่{' '}
        {thaiDateOfInstant(item.issued.effectiveAt)}
      </p>
      {item.atFormerDwelling && <p>ให้ยืมไว้ที่บ้านหลังก่อน</p>}
      <p className="text-sm text-mute">{enteredText(item.issued)}</p>
      <ReturnAction handle={handle} item={item} after={after} />
    </li>
  );
}

function ReturnedEntry({ item: { label, issued, returned } }: { item: ReturnedItem }) {
  const enteredText = useEnteredText();
  return (
    <li className="space-y-0.5 py-1.5 text-sm text-pretty break-words tabular-nums">
      <p>
        {thaiDateOfInstant(issued.effectiveAt)} – {thaiDateOfInstant(returned.effectiveAt)} ·{' '}
        {label}
      </p>
      <p className="text-mute">ให้ยืม: {enteredText(issued)}</p>
      <p className="text-mute">รับคืน: {enteredText(returned)}</p>
    </li>
  );
}
