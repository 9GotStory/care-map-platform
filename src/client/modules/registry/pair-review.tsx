import { useState } from 'react';
import { pairQueryOptions, type PairView } from './duplicate-queries';
import { ITEM_OUTCOME_WORD, pairText } from './item-text';
import { ItemView, ReadItem, Resolution } from './opened-item';
import { PairComparison } from './pair-comparison';
import { PairDecision } from './pair-decision';
import { raisedText } from './stamp-text';
import type { OpenedItem } from './work-queue';

/** One pair's resolution view (Spec #4 stories 57, 58; #60): both records, then the decision. */
export function PairReview(opened: OpenedItem) {
  return (
    <ReadItem query={pairQueryOptions(opened.handle)}>
      {(view, readAgain) => <ReviewedPair {...opened} view={view} readAgain={readAgain} />}
    </ReadItem>
  );
}

function ReviewedPair({
  handle,
  path,
  takesFocus,
  onDecided,
  onNext,
  view,
  readAgain,
}: OpenedItem & { view: PairView; readAgain: () => Promise<void> }) {
  const { item, people } = view;
  const [overtaken, setOvertaken] = useState(false);
  const [first, second] = people;
  if (!first || !second) {
    return (
      <p className="max-w-xl rounded-xl border border-line bg-card p-6">
        แสดงข้อมูลของคู่นี้ได้ไม่ครบ จึงยังตัดสินไม่ได้
      </p>
    );
  }
  const about = pairText(people.map(({ person }) => person));
  return (
    <ItemView
      about={about}
      asks="อาจซ้ำกัน"
      item={item}
      raised={raisedText(item)}
      takesFocus={takesFocus}
    >
      <PairComparison sides={[first, second]} wayBack={{ path, label: 'คู่ที่อาจซ้ำกัน' }} />
      {item.resolution ? (
        <Resolution resolution={item.resolution} overtaken={overtaken} onNext={onNext} />
      ) : (
        <PairDecision
          pairHandle={handle}
          onDecided={() => onDecided(`บันทึกว่า${ITEM_OUTCOME_WORD.not_same}แล้ว: ${about}`)}
          onOvertaken={async () => {
            await readAgain();
            setOvertaken(true);
          }}
        />
      )}
    </ItemView>
  );
}
