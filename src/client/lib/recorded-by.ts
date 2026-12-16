import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { thaiCalendarDateAt, thaiDayMonth, thaiTimeAt } from './thai-date';

/** Whom a stamp names: the Service Unit it was recorded for, or the District Health Office. */
export const organizationText = (organization: RecordedStamp['organization']) =>
  organization.kind === 'unit' ? (organization.name ?? 'ไม่ทราบชื่อหน่วย') : 'สสอ.สอง';

/** When a record took effect: the time, and the day too unless it was today. */
export function effectiveText(effectiveAt: string, now: number): string {
  const at = Date.parse(effectiveAt);
  const day = thaiCalendarDateAt(at);
  const time = thaiTimeAt(at);
  return day === thaiCalendarDateAt(now) ? time : `${thaiDayMonth(day)} ${time}`;
}
