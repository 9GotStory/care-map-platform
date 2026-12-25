import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf } from '../../registry/public-contract';
import type { PersonMonitoring } from '../enrollment/person-monitoring';
import { equipmentKindsInForce, kindLabelOf } from './declared-equipment-kinds';
import { equipmentIssuedFor, type IssuedEquipment } from './equipment-repository';
import { currentDwellingOf, issuingStanding } from './issuing';

/**
 * The equipment issued for one Person, as their PM2.5 section shows it (Spec #3 story 71): what
 * is still out, then what came back. Only what was issued under their own enrollments: a page
 * never tells that someone else in the house is monitored (Product Owner, 2026-12-25).
 */
export async function equipmentView(c: Context<AppEnv>, person: PersonMonitoring) {
  const registry = registryContractOf(c);
  const [dwelling, issued] = await Promise.all([
    currentDwellingOf(c, person),
    equipmentIssuedFor(c.env.DB, person.personId),
  ]);
  const standing = issuingStanding(person, dwelling);
  const [names, units, stands] = await Promise.all([
    displayNamesOf(
      c.env.DB,
      issued.flatMap((each) =>
        each.returned ? [each.issued.enteredBy, each.returned.enteredBy] : [each.issued.enteredBy],
      ),
    ),
    registry.serviceUnitNames(c.var.authorization),
    // A Dwelling merged away since is known by the ID that stands for it (ADR-0004).
    registry.standingDwellings(c.var.authorization, {
      dwellingIds: [...new Set(issued.map(({ dwellingId }) => dwellingId))],
    }),
  ]);
  const livesThere = new Set(
    stands.flatMap(({ dwellingId, standingDwellingId }) =>
      standingDwellingId === dwelling?.dwellingId ? [dwellingId] : [],
    ),
  );
  // A death ends the Residence too, and is no move.
  const hasLeft = ({ dwellingId }: IssuedEquipment) =>
    dwelling ? !livesThere.has(dwellingId) : person.state.vitalStatus !== 'deceased';
  const itemOf = async (item: IssuedEquipment) => ({
    // Names this item when its return is recorded.
    handle: await c.var.handles.issue('issued-equipment', item.equipmentId),
    // The same at every read, so that a form open on this item stays with it.
    mark: await c.var.handles.mark('issued-equipment', item.equipmentId),
    kind: item.kind,
    label: kindLabelOf(item.kindsVersion, item.kind),
    atFormerDwelling: hasLeft(item),
    issued: recordedStampOf(item.issued, names, units),
  });
  return {
    kinds: equipmentKindsInForce()?.kinds ?? [],
    issuing: standing.open
      ? {
          open: true as const,
          dwelling: {
            handle: await c.var.handles.issue('dwelling', standing.dwelling.dwellingId),
            houseNumber: standing.dwelling.houseNumber,
            villageNumber: standing.dwelling.villageNumber,
            villageName: standing.dwelling.villageName,
          },
        }
      : standing,
    out: await Promise.all(issued.filter(({ returned }) => returned === null).map(itemOf)),
    returned: await Promise.all(
      issued.flatMap(({ returned, ...item }) =>
        returned
          ? [
              itemOf({ ...item, returned }).then((shown) => ({
                ...shown,
                returned: recordedStampOf(returned, names, units),
              })),
            ]
          : [],
      ),
    ),
  };
}
