import type { RecordedStamp } from '@shared/schemas/recorded-stamp';

/** Whom a stamp names: the Service Unit it was recorded for, or the District Health Office. */
export const organizationText = (organization: RecordedStamp['organization']) =>
  organization.kind === 'unit' ? (organization.name ?? 'ไม่ทราบชื่อหน่วย') : 'สสอ.สอง';
