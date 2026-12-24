import { DataQualityTag } from '@/components/shell/data-quality-tag';
import type { VitalStatus } from '@shared/schemas/person';
import { VITAL_STATUS_LABEL } from '@/lib/person-labels';

/** A Vital Status beside a Person's other facts; unknown is a data-quality tag, never blank. */
export function VitalStatusText({ status }: { status: VitalStatus }) {
  if (status === 'unknown') return <DataQualityTag>ไม่ทราบสถานะการมีชีวิต</DataQualityTag>;
  return <span className="whitespace-nowrap">{VITAL_STATUS_LABEL[status]}</span>;
}
