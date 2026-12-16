import type { ItemOutcome, ItemState, PairOutcome } from '@shared/schemas/work-queues';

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

/** The outcomes of every queue, each said one way on lists, in saved messages and on a decided item. */
export const ITEM_OUTCOME_WORD: Record<ItemOutcome | PairOutcome, string> = {
  confirmed: 'ยืนยันตามเดิม',
  corrected: 'แก้ไขข้อมูลบ้าน',
  not_same: 'ไม่ใช่คนเดียวกัน',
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
