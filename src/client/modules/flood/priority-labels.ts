import type {
  CalculatedPriority,
  PriorityGap,
  PriorityLevel,
  PriorityOverrideView,
} from '@shared/schemas/evacuation-priority';
import { organizationText } from '@/lib/recorded-by';

export const PRIORITY_WORD: Record<PriorityLevel, string> = { high: 'สูง', mid: 'กลาง', low: 'ต่ำ' };

/** Why a priority cannot be worked out, each named as the gap it is. */
export const PRIORITY_GAP: Record<PriorityGap, string> = {
  no_criteria: 'ยังไม่มีเกณฑ์',
  devices_not_recorded: 'อุปกรณ์ยังไม่บันทึก',
  adl_not_assessed: 'ยังไม่ประเมิน ADL',
  caregiver_not_recorded: 'ผู้ดูแลยังไม่บันทึก',
};

export const NOT_CALCULABLE = 'ยังคำนวณไม่ได้';

/** The calculated value in words, for beside an override. */
export const calculatedText = (priority: CalculatedPriority) =>
  priority.state === 'calculated'
    ? `คำนวณได้ ${PRIORITY_WORD[priority.level]}`
    : `คำนวณได้: ${NOT_CALCULABLE}`;

/** Who made an override, as the line beneath its mark says (DESIGN.md: "ปรับโดย สสอ."). */
export const overriddenBy = (override: PriorityOverrideView) =>
  `ปรับโดย ${organizationText(override.recorded.organization)}`;
