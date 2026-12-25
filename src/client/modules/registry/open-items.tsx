import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { reviewFlag } from '@/lib/review-labels';
import { DUPLICATE_QUEUE_PATH, REVIEW_QUEUE_PATH, TRANSFER_QUEUE_PATH } from './review-address';
import { FoundPeople } from './found-people';
import type { PersonView } from './people-queries';
import { PossibleDuplicateTag } from './possible-duplicate-tag';
import { ResponsibleUnitText } from './responsible-unit-text';
import { raisedText, stampText, type Recorded } from './stamp-text';

type OpenItem = PersonView['openItems'][number];

/**
 * What about the Person waits for the District Health Office, the oldest first (#1
 * story 95). A question about the data is violet; a request that only waits is dashed
 * (DESIGN.md: Third Language, Dashed Means Pending).
 */
export function OpenItems({ items }: { items: readonly OpenItem[] }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="open-items-title"
      className="rounded-xl border border-line bg-card p-4"
    >
      <h2 id="open-items-title" className="mb-1 text-label font-semibold text-mute">
        เรื่องที่รอ สสอ.
      </h2>
      <ul className="divide-y divide-rule">
        {items.map((item, index) => (
          <li key={index} className="space-y-1 py-2 break-words tabular-nums">
            <OpenItemText item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type ReviewItem = Extract<OpenItem, { kind: 'data_quality_review' }>;

/** What waits, for an item of a type these screens have no words for. */
const SUBJECT_WAITS: Record<ReviewItem['subjectKind'], string> = {
  person: 'ข้อมูลของคนนี้รอ สสอ. ทบทวน',
  dwelling: 'ข้อมูลของบ้านหลังนี้รอ สสอ. ทบทวน',
};

function OpenItemText({ item }: { item: OpenItem }) {
  switch (item.kind) {
    case 'unassigned':
      return (
        <DataQualityItem opened={item.opened}>
          <ResponsibleUnitText unit={{ kind: 'unassigned' }} />
        </DataQualityItem>
      );
    case 'data_quality_review':
      return (
        <>
          <p>
            <DataQualityTag>
              {reviewFlag(itemTypeKey(item), SUBJECT_WAITS[item.subjectKind])}
            </DataQualityTag>
          </p>{' '}
          <p className="text-sm text-mute">{raisedText(item)}</p>
          <OpensItem path={REVIEW_QUEUE_PATH} handle={item.handle} />
        </>
      );
    case 'possible_duplicate':
      return (
        <>
          <p>
            <PossibleDuplicateTag />
          </p>{' '}
          {item.mayBe.length > 0 && (
            <>
              <p className="text-sm">อาจเป็นคนเดียวกับ</p>{' '}
              <FoundPeople
                people={item.mayBe}
                showsUnit={false}
                // Each is a pair of its own to decide; a unit, which decides none, has no way in.
                action={({ review, fullName }) =>
                  review !== null && (
                    <Link
                      to={`${DUPLICATE_QUEUE_PATH}#${review}`}
                      aria-label={`เปิดรายการนี้ เทียบกับ ${fullName}`}
                      className={smallLinkClass}
                    >
                      เปิดรายการนี้
                    </Link>
                  )
                }
              />
            </>
          )}{' '}
          {item.outOfReach && (
            <p className="text-sm text-pretty">
              {item.mayBe.length > 0 ? 'หรือ' : 'อาจเป็นคนเดียวกับ'}คนที่อยู่นอกความดูแลของบัญชีนี้
            </p>
          )}{' '}
          <p className="text-sm text-mute">ตั้งแต่ {stampText(item.opened)}</p>
        </>
      );
    case 'transfer_request':
      return (
        <>
          <PendingTransfer to={item.receivingUnit.name} />{' '}
          <p className="text-sm text-pretty">เหตุผล: {item.reason}</p>{' '}
          <p className="text-sm text-mute">
            {item.requestingUnit.name} ขอเมื่อ {stampText(item.opened)}
          </p>
          <OpensItem path={TRANSFER_QUEUE_PATH} handle={item.handle} />
        </>
      );
  }
}

/** The item in its queue, for the office only: whoever does not decide it is given no handle. */
function OpensItem({ path, handle }: { path: string; handle: string | null }) {
  if (handle === null) return null;
  return (
    <Link to={`${path}#${handle}`} className={smallLinkClass}>
      เปิดรายการนี้
    </Link>
  );
}

/** A Transfer request the office has not decided, dashed wherever it is said. */
export function PendingTransfer({ to }: { to: string }) {
  return (
    <p className="w-fit rounded-[4px] border-[1.5px] border-dashed border-ctl px-1.5 py-0.5 text-label font-semibold text-ink">
      ขอโอนไป {to} · รอ สสอ. ตัดสิน
    </p>
  );
}

function DataQualityItem({ opened, children }: { opened: Recorded; children: ReactNode }) {
  return (
    <>
      <p>{children}</p> <p className="text-sm text-mute">ตั้งแต่ {stampText(opened)}</p>
    </>
  );
}
