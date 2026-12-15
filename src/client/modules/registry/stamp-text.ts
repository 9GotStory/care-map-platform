import type { WorkItemOrigin } from '@shared/schemas/data-quality';
import { thaiDateOfInstant } from '@/lib/thai-date';

/** When something was recorded, and by whom unless the account is no longer known. */
export interface Recorded {
  at: string;
  by: string | null;
}

/** The day something was recorded and by whom, as every stamp on the person page says it. */
export const stampText = ({ at, by }: Recorded) =>
  `${thaiDateOfInstant(at)}${by ? ` โดย ${by}` : ''}`;

/** Where an item a check did not find came from (Spec #4 story 41). */
const RAISED_BY: Record<Exclude<WorkItemOrigin, 'automatic_check'>, string> = {
  migration: 'พบตอนย้ายข้อมูลเข้าระบบ',
  import_batch: 'พบตอนนำเข้าข้อมูลจากไฟล์',
  unit_report: 'หน่วยแจ้งเมื่อ',
  registration: 'แจ้งตอนลงทะเบียน',
};

/**
 * When a Data Quality Review item was raised and what raised it. A check that found it is
 * said to be the system's, so whoever saved the record never reads as having reported it.
 */
export function raisedText({ origin, opened }: { origin: WorkItemOrigin; opened: Recorded }) {
  if (origin !== 'automatic_check') return `${RAISED_BY[origin]} ${stampText(opened)}`;
  const from = opened.by ? ` จากข้อมูลที่ ${opened.by} บันทึก` : '';
  return `ระบบตรวจพบเมื่อ ${thaiDateOfInstant(opened.at)}${from}`;
}
