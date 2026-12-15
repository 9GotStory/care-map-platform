import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusRing, linkClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { itemTypeName } from '@/lib/review-labels';
import { usePageRead } from '@/lib/use-page-read';
import { wayBackState, type WayBack } from '@/lib/way-back';
import { itemTypeKey } from '@shared/schemas/data-quality';
import type { ItemOutcome } from '@shared/schemas/work-queues';
import { ItemStateMark } from './item-state';
import { aboutWhom, waitedText } from './item-text';
import { REGISTRATION_STATUS_LABEL, VITAL_STATUS_LABEL } from './people-labels';
import { ResponsibleUnitText } from './responsible-unit-text';
import { Decision } from './review-decision';
import { reviewQueryOptions, type ReviewView } from './review-queries';
import { raisedText, stampText } from './stamp-text';
import { VillageConflict } from './village-conflict';

const OUTCOME_LABEL: Record<ItemOutcome, string> = {
  confirmed: 'ยืนยันตามเดิม',
  corrected: 'แก้ไขข้อมูลบ้าน',
};

interface ItemReviewProps {
  handle: string;
  /** The address of this item, for the way back from a Person's page. */
  path: string;
  /** Whether opening it moves the keyboard to it: not when a saved decision is being said. */
  takesFocus: boolean;
  onDecided: (outcome: ItemOutcome, about: string) => Promise<void>;
  onNext: () => Promise<void>;
}

/** One item's resolution view (Spec #4 stories 8–16): what conflicts, who it is about, and the decision. */
export function ItemReview(props: ItemReviewProps) {
  const review = useQuery(reviewQueryOptions(props.handle));
  const read = usePageRead(review);
  const code = failureCode(read.failure);
  if (code === 'ITEM_NOT_FOUND') {
    return (
      <div className="max-w-xl rounded-xl border border-line bg-card p-6">
        <p className="font-semibold">เปิดรายการนี้ไม่ได้</p>
        <p className="mt-1 text-sm text-mute">รายการเปิดได้จากคิวหรือหน้าบุคคลในการเข้าใช้ครั้งนี้เท่านั้น</p>
      </div>
    );
  }
  if (read.status !== 'ready' || review.data === undefined) {
    return <PageReadState read={read} title="โหลดรายการนี้ไม่สำเร็จ" />;
  }
  return (
    <ReviewedItem
      {...props}
      view={review.data}
      readAgain={async () => {
        await review.refetch();
      }}
    />
  );
}

function ReviewedItem({
  handle,
  path,
  takesFocus,
  onDecided,
  onNext,
  view,
  readAgain,
}: ItemReviewProps & { view: ReviewView; readAgain: () => Promise<void> }) {
  const { item, subject, conflict, people } = view;
  const id = useId();
  const [correcting, setCorrecting] = useState(false);
  const [overtaken, setOvertaken] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // Once, as it opens: reading it again never moves the reader.
  const focusOnOpen = useRef(takesFocus);
  useEffect(() => {
    if (focusOnOpen.current) heading.current?.focus();
  }, []);
  const about = aboutWhom(subject.kind, people[0]?.fullName, people.length - 1);
  const isVillage = conflict?.kind === 'village_location';
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4">
      <header className="space-y-1">
        <h2
          id={id}
          ref={heading}
          tabIndex={-1}
          className={`scroll-mt-4 rounded-[4px] text-xl leading-snug font-bold break-words ${focusRing}`}
        >
          {about}
        </h2>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
          <span className="font-semibold">{itemTypeName(itemTypeKey(item))}</span>{' '}
          <ItemStateMark state={item.state} />{' '}
          {item.waitedDays !== null && (
            <span className="text-sm">{waitedText(item.waitedDays)}</span>
          )}
        </p>
        <p className="text-sm text-pretty text-mute tabular-nums">{raisedText(item)}</p>
      </header>
      {isVillage ? (
        <VillageConflict conflict={conflict} />
      ) : (
        <p className="rounded-xl border border-line bg-card p-4 text-pretty">
          หน้านี้ยังแสดงหลักฐานของรายการประเภทนี้ไม่ได้ ตรวจจากหน้าที่แจ้งเรื่องนี้ก่อนตัดสิน
        </p>
      )}
      {/* While the house is corrected, its form lists everyone the correction is for. */}
      {!correcting && (
        <PeopleAbout kind={subject.kind} people={people} wayBack={{ path, label: 'รายการทบทวน' }} />
      )}
      {overtaken && <SaveFailure reason="มีผู้อื่นตัดสินรายการนี้ไปก่อนแล้ว ผลการตัดสินอยู่ด้านล่าง" />}
      {item.resolution ? (
        <>
          <Resolution resolution={item.resolution} />
          {overtaken && (
            <button type="button" onClick={() => void onNext()} className={secondaryButtonClass}>
              ไปรายการถัดไป
            </button>
          )}
        </>
      ) : (
        <Decision
          item={handle}
          version={view.version}
          house={
            isVillage && subject.handle !== null && view.version !== null
              ? { handle: subject.handle, version: view.version }
              : null
          }
          correcting={correcting}
          setCorrecting={setCorrecting}
          onDecided={(outcome) => onDecided(outcome, about)}
          onOvertaken={async () => {
            await readAgain();
            setCorrecting(false);
            setOvertaken(true);
          }}
          readAgain={readAgain}
        />
      )}
    </section>
  );
}

/** Everyone the item is about as they stand now, each opening their own page. */
function PeopleAbout({
  kind,
  people,
  wayBack,
}: {
  kind: ReviewView['subject']['kind'];
  people: ReviewView['people'];
  wayBack: WayBack;
}) {
  const id = useId();
  return (
    <div className="space-y-1 rounded-xl border border-line bg-card p-4">
      <h3 id={id} className="text-title font-bold tabular-nums">
        {kind === 'dwelling' ? `คนที่อยู่บ้านหลังนี้ ${people.length} คน` : 'คนในรายการนี้'}
      </h3>
      {people.length === 0 ? (
        <p className="text-mute">ไม่มีคนในทะเบียนอยู่บ้านหลังนี้แล้ว</p>
      ) : (
        <ul aria-labelledby={id} className="divide-y divide-rule">
          {people.map((person) => (
            <li key={person.handle} className="py-2 break-words tabular-nums last:pb-0">
              <p>
                <Link
                  to={`/person#${person.handle}`}
                  state={wayBackState(wayBack)}
                  className={`${linkClass} inline-flex min-h-11 items-center sm:min-h-0`}
                >
                  {person.fullName}
                </Link>{' '}
                <AgeText age={person.age} />
              </p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <ResponsibleUnitText unit={person.responsibleUnit} />{' '}
                <span>ทะเบียน: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}</span>{' '}
                {person.vitalStatus === 'unknown' ? (
                  <DataQualityTag>ไม่ทราบสถานะการมีชีวิต</DataQualityTag>
                ) : (
                  <span>{VITAL_STATUS_LABEL[person.vitalStatus]}</span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How an item was decided, kept to read (Spec #4 story 12). */
function Resolution({ resolution }: { resolution: NonNullable<ReviewView['item']['resolution']> }) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="space-y-1 rounded-xl border border-line bg-card p-4 tabular-nums"
    >
      <h3 id={id} className="text-label font-semibold text-mute">
        ผลการตัดสิน
      </h3>
      <p className="text-title font-bold">{OUTCOME_LABEL[resolution.outcome]}</p>
      <p className="text-pretty break-words whitespace-pre-line">เหตุผล: {resolution.reason}</p>
      <p className="text-sm text-mute">{stampText(resolution.decided)}</p>
    </div>
  );
}
