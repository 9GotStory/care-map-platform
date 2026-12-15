import { useId, type ReactNode } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { LocationText } from '@/components/shell/location-text';
import { addressLine } from './address-line';
import { RESIDENCE_SOURCE_LABEL } from './people-labels';
import type { ReviewView } from './review-queries';
import { stampText, type Recorded } from './stamp-text';

type Conflict = Extract<ReviewView['conflict'], { kind: 'village_location' }>;
type Side = Conflict['current'];

/** The subdistrict a location falls in, as far as the system can tell. */
function locatedText({ locatedIn }: Side['location']) {
  if (!locatedIn) return 'อยู่นอกเขตทุกตำบลที่ระบบรู้จัก';
  return locatedIn.name === null ? `ตำบลรหัส ${locatedIn.code}` : `ต.${locatedIn.name}`;
}

const positionText = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

/** Where a value came from, when and by whom, in one line. */
const sourceText = ({ source, recorded }: { source: string; recorded: Recorded }) =>
  `(${RESIDENCE_SOURCE_LABEL[source] ?? 'ไม่ทราบที่มา'} · ${stampText(recorded)})`;

/** The same inside a sentence, where the location itself is the subject. */
function wasLocatedText(location: Side['location']) {
  if (!location.position) return 'ไม่มีพิกัด';
  return `พิกัด${location.locatedIn ? 'อยู่ใน ' : ''}${locatedText(location)} ${positionText(location.position)}`;
}

function verdictOf({ current, changedSinceRaised }: Conflict) {
  if (current.conflicts) {
    return 'สองค่านี้ไม่ตรงกัน ระบบยังใช้หมู่บ้านตามที่อยู่ จนกว่าจะมีคนแก้';
  }
  if (!current.location.position) return 'ตอนนี้ไม่มีพิกัดให้เทียบ ระบบใช้หมู่บ้านตามที่อยู่';
  return changedSinceRaised ? 'ตอนนี้ตรงกันแล้ว เพราะข้อมูลบ้านถูกแก้หลังจากพบเรื่องนี้' : 'ตอนนี้ตรงกันแล้ว';
}

/**
 * The village in the address and the subdistrict the location falls in, side by side, each
 * with where it came from; neither is said to be right (Spec #4 stories 8, 45, 51).
 */
export function VillageConflict({ conflict }: { conflict: Conflict }) {
  const { address, location } = conflict.current;
  return (
    <div className="space-y-2">
      <div className="grid overflow-hidden rounded-xl border border-line bg-card max-sm:divide-y max-sm:divide-line sm:grid-cols-2 sm:divide-x sm:divide-line">
        <Value
          label="ที่อยู่ที่บันทึก"
          value={`ต.${address.subdistrict.name}`}
          source={address.source}
          recorded={address.recorded}
        >
          {address.houseNumber} {address.village.name} ม.{address.village.villageNumber}
        </Value>
        <Value
          label="ตำบลที่พิกัดอยู่"
          value={
            location.position ? locatedText(location) : <DataQualityTag>ไม่มีพิกัด</DataQualityTag>
          }
          source={location.source}
          recorded={location.recorded}
        >
          {location.position && (
            <>
              <span className="select-text">{positionText(location.position)}</span>{' '}
              <LocationText location={location} />
            </>
          )}
        </Value>
      </div>
      <p className="text-pretty">{verdictOf(conflict)}</p>
      {conflict.changedSinceRaised && <RaisedOn {...conflict.raised} />}
    </div>
  );
}

/** The values the item was raised on, kept beside what the record says now (story 11). */
function RaisedOn({ address, location }: Conflict['raised']) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="text-sm text-pretty text-mute tabular-nums">
      <p id={id} className="font-semibold">
        ตอนที่พบ
      </p>
      <p>
        ที่อยู่ {addressLine(address)} {sourceText(address)}
      </p>
      <p>
        {wasLocatedText(location)} {sourceText(location)}
      </p>
    </div>
  );
}

function Value({
  label,
  value,
  source,
  recorded,
  children,
}: {
  label: string;
  value: ReactNode;
  source: string;
  recorded: Recorded;
  children: ReactNode;
}) {
  const id = useId();
  const from = RESIDENCE_SOURCE_LABEL[source];
  return (
    <div role="group" aria-labelledby={id} className="space-y-0.5 px-4 py-3 tabular-nums">
      <p id={id} className="text-label font-semibold text-mute">
        {label}
      </p>
      <p className="text-title font-bold text-pretty break-words">{value}</p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 break-words">{children}</p>
      <p className="text-sm text-mute">
        {from ?? <DataQualityTag>ไม่ทราบที่มา</DataQualityTag>} · {stampText(recorded)}
      </p>
    </div>
  );
}
