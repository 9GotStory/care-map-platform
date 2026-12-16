import type {
  EvacuationStatus,
  EvacuationStatusView,
  RecordEvacuationStatus,
  StayingReason,
} from '@shared/schemas/evacuation-status';
import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { thaiCalendarDateAt, thaiDayMonth, thaiTimeAt } from '@/lib/thai-date';
import type { RecordedStatus } from './flood-queries';

/** The five statuses in the order they are always shown: not yet contacted first (DESIGN.md). */
export const STATUS_WORD: Record<EvacuationStatus, string> = {
  not_contacted: 'ยังไม่ได้ติดต่อ',
  awaiting: 'รออพยพ',
  evacuated: 'อพยพแล้ว',
  staying_in_place: 'อยู่ที่เดิม',
  unreachable: 'ติดต่อไม่ได้',
};
export const STATUSES = Object.keys(STATUS_WORD) as EvacuationStatus[];

export const STAYING_REASON: Record<StayingReason, string> = {
  refused_to_move: 'ไม่ยอมย้าย',
  judged_safe: 'ประเมินแล้วว่าปลอดภัย',
};

/** When a status took effect: the time, and the day too unless it was today. */
export function effectiveText(effectiveAt: string, now: number): string {
  const at = Date.parse(effectiveAt);
  const day = thaiCalendarDateAt(at);
  const time = thaiTimeAt(at);
  return day === thaiCalendarDateAt(now) ? time : `${thaiDayMonth(day)} ${time}`;
}

const organizationText = (organization: RecordedStamp['organization']) =>
  organization.kind === 'unit' ? (organization.name ?? 'ไม่ทราบชื่อหน่วย') : 'สสอ.สอง';

/** The stamp's second line: when, and by whom, or that nothing is recorded (The Dated Stamp Rule). */
export const stampLine = ({ recorded }: EvacuationStatusView, now: number) =>
  recorded
    ? `${effectiveText(recorded.effectiveAt, now)} · ${organizationText(recorded.organization)}`
    : 'ยังไม่มีบันทึก';

/** Whoever entered it, for the panel: the stamp has room only for their organization. */
export const recorderText = ({ by }: RecordedStamp) =>
  by === null ? 'ไม่ทราบชื่อผู้บันทึก' : `บันทึกโดย ${by}`;

/** What only that status carries, named as missing where the record cannot say (DESIGN.md). */
function detailText(view: EvacuationStatusView): string {
  switch (view.status) {
    case 'evacuated': {
      const { destination } = view;
      const place = destination.kind === 'location' ? destination.name : destination.note;
      return place === null ? 'ไม่ทราบจุดอพยพ' : `ไปที่ ${place}`;
    }
    case 'staying_in_place':
      return view.reason === null ? 'ไม่ทราบเหตุผล' : STAYING_REASON[view.reason];
    case 'unreachable':
      return view.note ?? '';
    default:
      return '';
  }
}

/** A status in words, with its detail. */
export const statusText = (view: EvacuationStatusView) =>
  `${STATUS_WORD[view.status]} ${detailText(view)}`.trim();

/** What a save did, with the status and its time (Spec #2 story 46), a late entry told apart (story 50). */
export function savedText(
  update: RecordEvacuationStatus,
  { becameCurrent, current }: RecordedStatus,
  now: number,
): string {
  const when = (effectiveAt: string | undefined) =>
    effectiveAt === undefined ? '' : ` เมื่อ ${effectiveText(effectiveAt, now)}\u00a0น.`;
  const standing = `${STATUS_WORD[current.status]}${when(current.recorded?.effectiveAt)}`;
  return becameCurrent
    ? `บันทึกแล้ว: ${standing}`
    : `บันทึก ${STATUS_WORD[update.status]}${when(update.effectiveAt)} ลงประวัติแล้ว สถานะปัจจุบันยังเป็น ${standing} เพราะเกิดขึ้นทีหลัง`;
}
