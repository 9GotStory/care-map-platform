import {
  MAX_PROTECTION_QUANTITY,
  type RecordProtectionAction,
} from '@shared/schemas/pm25-protection';
import { NOT_ENTERED } from '@/lib/date-draft';
import { momentNow, type MomentDraft } from '@/lib/moment-draft';
import { effectiveOf, NOT_CHOSEN, type NotBefore } from './effective-draft';

/** A Protection Action as filled in. It has nowhere to name a Person (BEH-043). */
export interface ProtectionDraft {
  subdistrict: string;
  type: string;
  quantity: string;
  at: MomentDraft;
  /** Whether the time was changed: if not, the server decides it as the action is saved. */
  timed: boolean;
}

export const emptyProtectionDraft = (now: number): ProtectionDraft => ({
  subdistrict: '',
  type: '',
  quantity: '',
  at: momentNow(now),
  timed: false,
});

export type ProtectionField = 'subdistrict' | 'type' | 'quantity' | 'on' | 'time';
export type ProtectionProblems = Partial<Record<ProtectionField, string>>;
/** A Protection Action's values, before the ID that names it. */
export type ProtectionValues = Omit<RecordProtectionAction, 'action'>;

const LIMIT = MAX_PROTECTION_QUANTITY.toLocaleString('th-TH');

/** A quantity as typed, "1500" or "1,500": a whole number of one or more; or what is wrong. */
export function quantityOf(typed: string): { quantity: number } | { problem: string } {
  const text = typed.trim();
  if (text === '') return { problem: NOT_ENTERED };
  // A comma only where it parts thousands, so that "1,5" is never read as fifteen.
  const quantity = /^(\d+|\d{1,3}(,\d{3})+)$/.test(text) ? Number(text.replaceAll(',', '')) : 0;
  return quantity >= 1 && quantity <= MAX_PROTECTION_QUANTITY
    ? { quantity }
    : { problem: `กรอกเป็นจำนวนเต็ม ตั้งแต่ 1 ถึง ${LIMIT}` };
}

/** The Protection Action a draft makes, or what stops each field. */
export function protectionOf(
  draft: ProtectionDraft,
  { notBefore, now }: { notBefore: NotBefore; now: number },
): { values: ProtectionValues } | { problems: ProtectionProblems } {
  const amount = quantityOf(draft.quantity);
  const effective = effectiveOf(draft, notBefore, now);
  const problems: ProtectionProblems = {
    ...(draft.subdistrict === '' && { subdistrict: NOT_CHOSEN }),
    ...(draft.type === '' && { type: NOT_CHOSEN }),
    ...('problem' in amount && { quantity: amount.problem }),
    ...('problems' in effective && effective.problems),
  };
  if (Object.keys(problems).length > 0 || 'problem' in amount || 'problems' in effective) {
    return { problems };
  }
  return {
    values: {
      subdistrictCode: draft.subdistrict,
      type: draft.type,
      quantity: amount.quantity,
      ...effective,
    },
  };
}
