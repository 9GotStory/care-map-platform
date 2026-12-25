import { useId, useState } from 'react';
import { Link } from 'react-router';
import { AgeText } from '@/components/shell/age-text';
import { linkClass } from '@/components/shell/form-controls';
import { itemTypeName } from '@/lib/review-labels';
import { wayBackState, type WayBack } from '@/lib/way-back';
import { REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { aboutWhom, ITEM_OUTCOME_WORD } from './item-text';
import { ItemView, ReadItem, Resolution } from './opened-item';
import { ResponsibleUnitText } from './responsible-unit-text';
import { VitalStatusText } from './vital-status-text';
import { Decision, type Decided } from './review-decision';
import { reviewQueryOptions, type ReviewView } from './review-queries';
import { VillageConflict } from './village-conflict';
import { raisedText } from './stamp-text';
import type { OpenedItem } from './work-queue';

/** Said when the corrected values still disagree: the count does not drop, and why. */
const RAISED_AGAIN = 'พิกัดยังไม่ตรงกับตำบล บ้านหลังนี้จึงกลับเข้าคิวเป็นรายการใหม่';

const decidedText = ({ outcome, raisedAgain }: Decided, about: string) =>
  `${ITEM_OUTCOME_WORD[outcome]}แล้ว: ${about}${raisedAgain ? ` ${RAISED_AGAIN}` : ''}`;

/** One item's resolution view (Spec #4 stories 8–16): what conflicts, who it is about, and the decision. */
export function ItemReview(opened: OpenedItem) {
  return (
    <ReadItem query={reviewQueryOptions(opened.handle)}>
      {(view, readAgain) => <ReviewedItem {...opened} view={view} readAgain={readAgain} />}
    </ReadItem>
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
}: OpenedItem & { view: ReviewView; readAgain: () => Promise<void> }) {
  const { item, subject, conflict, people } = view;
  const [correcting, setCorrecting] = useState(false);
  const [overtaken, setOvertaken] = useState(false);
  const about = aboutWhom(subject.kind, people[0]?.fullName, people.length - 1);
  const isVillage = conflict?.kind === 'village_location';
  return (
    <ItemView
      about={about}
      asks={itemTypeName(itemTypeKey(item))}
      item={item}
      raised={raisedText(item)}
      takesFocus={takesFocus}
    >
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
      {item.resolution ? (
        <Resolution resolution={item.resolution} overtaken={overtaken} onNext={onNext} />
      ) : (
        <Decision
          itemHandle={handle}
          version={view.version}
          dwellingHandle={isVillage ? subject.handle : null}
          correcting={correcting}
          setCorrecting={setCorrecting}
          onDecided={(decided) => onDecided(decidedText(decided, about))}
          onOvertaken={async () => {
            await readAgain();
            setCorrecting(false);
            setOvertaken(true);
          }}
          readAgain={readAgain}
        />
      )}
    </ItemView>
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
                <VitalStatusText status={person.vitalStatus} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
