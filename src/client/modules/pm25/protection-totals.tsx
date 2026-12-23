import { useOrganizationText } from '@/features/session/district-health-office';
import { PROTECTION_TITLE, quantityText } from './protection-labels';
import type { ProtectionTotal } from './protection-queries';
import { SubdistrictName } from './subdistrict-name';

/** The totals of each subdistrict together, in the order the server gives them. */
function bySubdistrict(totals: readonly ProtectionTotal[]): ProtectionTotal[][] {
  const groups = new Map<string, ProtectionTotal[]>();
  for (const total of totals) {
    const group = groups.get(total.subdistrict.code);
    if (group) group.push(total);
    else groups.set(total.subdistrict.code, [total]);
  }
  return [...groups.values()];
}

/**
 * How much of each measure was done, by subdistrict and recorder (Spec #3 story 69). Each is in
 * its own unit, so there is no total of them all. On a phone, a card for each subdistrict.
 */
export function ProtectionTotals({ totals }: { totals: readonly ProtectionTotal[] }) {
  const organizationText = useOrganizationText();
  return (
    <table
      aria-label={PROTECTION_TITLE}
      className="w-full border-collapse tabular-nums max-sm:block max-sm:space-y-2.5 sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card"
    >
      <thead className="bg-soft max-sm:sr-only">
        <tr className="text-left text-label font-semibold text-mute">
          <th scope="col" className="h-10 px-4">
            ตำบล
          </th>
          <th scope="col" className="h-10 px-3">
            มาตรการ
          </th>
          <th scope="col" className="h-10 px-3">
            หน่วยที่บันทึก
          </th>
          <th scope="col" className="h-10 px-4 text-right">
            จำนวน
          </th>
        </tr>
      </thead>
      {bySubdistrict(totals).map((group) => (
        <tbody
          key={group[0]?.subdistrict.code}
          className="border-line max-sm:block max-sm:rounded-xl max-sm:border max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:border-t"
        >
          {group.map(({ subdistrict, label, quantity, unit, organization }, index) => (
            <tr
              // Read only; two recorders may both be without a name now.
              key={index}
              className="border-rule align-baseline max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:py-1.5 sm:not-first:border-t"
            >
              {index === 0 && (
                <th
                  scope="rowgroup"
                  rowSpan={group.length}
                  className="px-4 py-[9px] text-left font-semibold break-words max-sm:col-span-2 max-sm:p-0 max-sm:pb-1.5"
                >
                  <SubdistrictName subdistrict={subdistrict} />
                </th>
              )}
              <td className="px-3 py-[9px] break-words max-sm:p-0">{label}</td>
              <td className="px-3 py-[9px] break-words text-mute max-sm:order-last max-sm:col-span-2 max-sm:p-0 max-sm:text-sm">
                {organizationText(organization)}
              </td>
              <td className="px-4 py-[9px] text-right font-semibold max-sm:p-0">
                {quantityText({ quantity, unit })}
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
