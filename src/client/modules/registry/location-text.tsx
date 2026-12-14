import { DataQualityTag } from '@/components/shell/data-quality-tag';
import type { LocationState } from '@shared/schemas/person';

/** A Dwelling's location as a page shows it: never its position, only how far to trust it. */
export interface LocationView {
  state: LocationState;
  accuracyMeters: number | null;
}

/** How far to trust a Dwelling's location (#17): a verified one with the accuracy the device reported. */
export function LocationText({ location }: { location: LocationView }) {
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
