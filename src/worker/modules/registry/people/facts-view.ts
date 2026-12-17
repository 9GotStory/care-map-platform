import { addressView } from './address-view';
import type { FactsInEffect } from './facts-in-effect';
import { responsibleUnitOf } from './person-repository';

/** What is in effect for a Person, as a page shows it before something about them is confirmed. */
export const factsView = (facts: FactsInEffect) => ({
  memberships: facts.memberships.map(({ vulnerabilityGroup }) => vulnerabilityGroup),
  residence: facts.dwelling && addressView(facts.dwelling),
  responsibleUnit: responsibleUnitOf({
    serviceUnitId: facts.responsibility?.serviceUnitId ?? null,
    serviceUnitName: facts.responsibility?.name ?? null,
  }),
  supportingUnits: facts.supporting.map(({ serviceUnitId, name }) => ({ serviceUnitId, name })),
});
