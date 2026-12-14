import { DataQualityTag } from '@/components/shell/data-quality-tag';
import type { PersonView } from './people-queries';

/** How far to trust a Dwelling's location (#17): a verified one with the accuracy the device reported. */
export function LocationText({
  location,
}: {
  location: NonNullable<PersonView['dwelling']>['location'];
}) {
  if (location.state === 'none') return <DataQualityTag>ไม่มีพิกัด</DataQualityTag>;
  if (location.state === 'unverified') return <DataQualityTag>พิกัดยังไม่ยืนยัน</DataQualityTag>;
  return (
    <span className="text-sm text-mute tabular-nums">
      {location.accuracyMeters === null
        ? 'ยืนยันพิกัดแล้ว'
        : `ยืนยันพิกัดแล้ว ±${Math.round(location.accuracyMeters)} ม.`}
    </span>
  );
}
