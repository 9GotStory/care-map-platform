import type { ItemOutcome, ItemState } from '@shared/schemas/work-queues';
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

export const ITEM_STATE_WORD: Record<ItemState, string> = {
  open: 'เปิดอยู่',
  resolved: 'ตัดสินแล้ว',
};

export const ITEM_OUTCOME_WORD: Record<ItemOutcome, string> = {
  confirmed: 'ยืนยันตามเดิม',
  corrected: 'แก้ไขข้อมูลบ้าน',
  not_same: 'ไม่ใช่คนเดียวกัน',
};
