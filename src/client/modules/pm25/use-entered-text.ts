import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { useOrganizationText } from '@/features/session/district-health-office';
import { thaiDateOfInstant } from '@/lib/thai-date';

/** The quiet line beneath a fact of the section: when it was entered, by whom and for which unit. */
export function useEnteredText() {
  const organizationText = useOrganizationText();
  return ({ enteredAt, by, organization }: RecordedStamp) =>
    `บันทึก ${thaiDateOfInstant(enteredAt)} โดย ${by ?? 'ไม่ทราบชื่อ'} (${organizationText(organization)})`;
}
