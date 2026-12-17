import { addressView } from './address-view';
import type { FactsInEffect } from './facts-in-effect';

/**
 * What should end for a Person who moved out, and has not: each is ended only once someone
 * confirms it (#1 story 115). The unit responsible comes last, for with it goes its staff's access.
 */
export function movedOutChecklist({
  memberships,
  dwelling,
  supporting,
  responsibility,
}: FactsInEffect) {
  return [
    ...memberships.map(({ vulnerabilityGroup }) => ({
      kind: 'membership' as const,
      vulnerabilityGroup,
    })),
    ...(dwelling === null ? [] : [{ kind: 'residence' as const, address: addressView(dwelling) }]),
    ...supporting.map(({ serviceUnitId, name }) => ({
      kind: 'supporting_unit' as const,
      unit: { serviceUnitId, name },
    })),
    ...(responsibility === null
      ? []
      : [
          {
            kind: 'responsible_unit' as const,
            unit: { serviceUnitId: responsibility.serviceUnitId, name: responsibility.name },
          },
        ]),
  ];
}
