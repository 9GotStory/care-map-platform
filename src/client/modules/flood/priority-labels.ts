import type {
  CalculatedPriority,
  PriorityGap,
  PriorityLevel,
  PriorityOverrideView,
} from '@shared/schemas/evacuation-priority';
import { useOrganizationText } from '@/features/session/district-health-office';

export const PRIORITY_WORD: Record<PriorityLevel, string> = { high: 'สูง', mid: 'กลาง', low: 'ต่ำ' };

/** Why a priority cannot be worked out, each named as the gap it is. */
export const PRIORITY_GAP: Record<PriorityGap, string> = {
  no_criteria: 'ยังไม่มีเกณฑ์',
  devices_not_recorded: 'อุปกรณ์ยังไม่บันทึก',
  adl_not_assessed: 'ยังไม่ประเมิน ADL',
  caregiver_not_recorded: 'ผู้ดูแลยังไม่บันทึก',
};

export const NOT_CALCULABLE = 'ยังคำนวณไม่ได้';

/** What a level already is, beside it among the levels to choose from. */
export const IN_FORCE_NOTE = 'ระดับตอนนี้';
export const CALCULATED_NOTE = 'ค่าที่คำนวณได้';

/** What withdrawing an override leaves: the calculated level, or what keeps it from one. */
export const withdrawalText = (priority: CalculatedPriority) =>
  priority.state === 'calculated'
    ? `ความสำคัญจะกลับเป็น ${PRIORITY_WORD[priority.level]} ตามที่คำนวณได้ และลำดับอาจเปลี่ยน`
    : `ความสำคัญจะกลับเป็น${NOT_CALCULABLE} เพราะ${priority.reasons
        .map((reason) => PRIORITY_GAP[reason])
        .join(', ')} และลำดับอาจเปลี่ยน`;

/** The calculated value in words, for beside an override. */
export const calculatedText = (priority: CalculatedPriority) =>
  priority.state === 'calculated'
    ? `คำนวณได้ ${PRIORITY_WORD[priority.level]}`
    : `คำนวณได้: ${NOT_CALCULABLE}`;

/** Who made an override, as the line beneath its mark says (DESIGN.md: "ปรับโดย สสอ."). */
export function useOverriddenBy() {
  const organizationText = useOrganizationText();
  return (override: PriorityOverrideView) =>
    `ปรับโดย ${organizationText(override.recorded.organization)}`;
}
