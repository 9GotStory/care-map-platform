/**
 * A contact number as it is read out (DESIGN.md: tabular figures): a mobile as
 * 081-000-0016, a landline as 02-000-0016. Stored as digits only (#16).
 */
export function contactNumberText(digits: string): string {
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  return digits;
}
