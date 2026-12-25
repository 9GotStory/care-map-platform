import type {
  ItemOutcome,
  ItemState,
  PairOutcome,
  TransferCancellation,
  TransferOutcome,
} from '@shared/schemas/work-queues';

/** Who an item is about: the first of them by name, and how many more. */
export function aboutWhom(
  kind: 'person' | 'dwelling',
  first: string | null | undefined,
  others: number,
) {
  if (first == null) return kind === 'dwelling' ? 'บ้านที่ไม่มีคนในทะเบียนอยู่แล้ว' : 'ไม่พบชื่อในทะเบียน';
  return others > 0 ? `${first} และอีก ${others} คน` : first;
}

/** How long an open item has waited, with no overdue state (Spec #4; brief, decision 6). */
export const waitedText = (days: number) => (days === 0 ? 'เปิดวันนี้' : `รอมา ${days} วัน`);

/** The two Persons of a pair, in the pair's order. */
export const pairText = (people: readonly { fullName: string }[]) =>
  people.map(({ fullName }) => fullName).join(' กับ ');

export const ITEM_STATE_WORD: Record<ItemState, string> = {
  open: 'เปิดอยู่',
  resolved: 'ตัดสินแล้ว',
};

/** How an item of any queue may end. */
export type AnyOutcome = ItemOutcome | PairOutcome | TransferOutcome;

/** The outcomes of every queue, each said one way on lists, in saved messages and on a decided item. */
export const ITEM_OUTCOME_WORD: Record<AnyOutcome, string> = {
  confirmed: 'ยืนยันตามเดิม',
  corrected: 'แก้ไขข้อมูลบ้าน',
  not_same: 'ไม่ใช่คนเดียวกัน',
  approved: 'อนุมัติการโอน',
  rejected: 'ไม่อนุมัติการโอน',
  withdrawn: 'หน่วยถอนคำขอ',
  cancelled: 'ยกเลิกอัตโนมัติ',
};

/** The outcomes nobody at the office decided, so that they are never said to have. */
const NOT_DECIDED: readonly AnyOutcome[] = ['withdrawn', 'cancelled'];

/** Of an item that no longer waits when nothing says it was decided. */
export const ENDED = 'สิ้นสุดแล้ว';

/** What is said of an item that no longer waits: that it was decided, or only that it ended. */
export const settledText = (outcome: AnyOutcome) =>
  NOT_DECIDED.includes(outcome)
    ? ({ state: ENDED, since: 'สิ้นสุดเมื่อ' } as const)
    : ({ state: ITEM_STATE_WORD.resolved, since: 'ตัดสินเมื่อ' } as const);

/** What cancelled a request that nobody decided (story 117). */
export const CANCELLED_BECAUSE: Record<TransferCancellation, string> = {
  deceased: 'คนนี้เสียชีวิต',
  registered_in_error: 'รายชื่อนี้ขึ้นทะเบียนผิดพลาด',
};

/** Where a row's Person or house is, as far as it is recorded. */
export const placeText = ({
  houseNumber,
  village,
  subdistrict,
}: {
  houseNumber?: string | null;
  village: { name: string; villageNumber: number } | null;
  subdistrict: { name: string } | null;
}) =>
  village &&
  [
    houseNumber,
    `${village.name} ม.${village.villageNumber}`,
    subdistrict && `ต.${subdistrict.name}`,
  ]
    .filter(Boolean)
    .join(' ');
