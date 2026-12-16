import { addressView } from './address-view';
import type { EndedByDeath } from './death-correction-repository';

/** The checklist as a page shows it: what the death ended, and which of it waits to be confirmed. */
export function checklistView(ended: EndedByDeath) {
  const unitOf = ({ serviceUnitId, name }: { serviceUnitId: string; name: string }) => ({
    serviceUnitId,
    name,
  });
  return [
    ...ended.memberships.map(({ vulnerabilityGroup, state }) => ({
      kind: 'membership' as const,
      vulnerabilityGroup,
      state,
    })),
    ...(ended.residence === null
      ? []
      : [
          {
            kind: 'residence' as const,
            address: addressView(ended.residence),
            state: ended.residence.state,
          },
        ]),
    ...(ended.responsibility === null
      ? []
      : [
          {
            kind: 'responsible_unit' as const,
            unit: unitOf(ended.responsibility),
            state: ended.responsibility.state,
          },
        ]),
    ...ended.supporting.map((unit) => ({
      kind: 'supporting_unit' as const,
      unit: unitOf(unit),
      state: unit.state,
    })),
  ];
}
