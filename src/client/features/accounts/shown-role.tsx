import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { ROLE_LABEL, roleText } from './labels';
import type { ShownRole } from './queries';

const NOT_KNOWN = {
  unknown: 'ไม่พบหน่วยนี้ในทะเบียน',
  unchecked: 'ยังตรวจหน่วยนี้กับทะเบียนไม่ได้',
} as const;

/**
 * A role an account holds, Service Unit Staff with their unit by its name in master data. A unit
 * master data does not hold, or that cannot be checked, is named by the ID recorded and says so
 * in the data-quality language, never as normal (#97).
 */
export function RoleText({ assignment }: { assignment: ShownRole }) {
  if (assignment.role !== 'service_unit_staff') return ROLE_LABEL[assignment.role];
  const { serviceUnit } = assignment;
  if (serviceUnit.state === 'known') {
    return `${ROLE_LABEL.service_unit_staff} (${serviceUnit.name})`;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>{roleText(assignment)}</span>
      <DataQualityTag>{NOT_KNOWN[serviceUnit.state]}</DataQualityTag>
    </span>
  );
}
