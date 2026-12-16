import type { Context } from 'hono';
import type { DwellingChoice, NewDwelling } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { exists } from '../master-data/master-data-repository';
import { dwellingInReach, villageCodeOf } from './dwelling-repository';
import { FIRST_ADDRESS_VERSION, newDwellingStatements, type Recorded } from './person-repository';
import { villageCheckStatements } from './village-check';

/** Where a Person will live: a Dwelling ID, its village, and the new Dwelling when one is to be created. */
export interface SettledDwelling {
  dwellingId: string;
  villageCode: string;
  created: NewDwelling | null;
}

/** What a chosen handle that is not in reach gets: nothing that says whether the Dwelling exists. */
export const DWELLING_NOT_FOUND = {
  code: 'DWELLING_NOT_FOUND',
  message: 'No such Dwelling in reach',
  status: 404,
} as const;

/**
 * Settles a Dwelling choice (#1 story 81): an existing Dwelling by its handle, in
 * reach only through someone in scope living there now; or a new one, whose
 * village must be in master data.
 */
export async function settleDwelling(
  c: Context<AppEnv>,
  choice: DwellingChoice,
): Promise<SettledDwelling | { refusal: Refusal }> {
  if ('handle' in choice) {
    const dwellingId = await c.var.handles.resolve('dwelling', choice.handle);
    const villageCode =
      dwellingId && (await dwellingInReach(c.env.DB, c.var.organizationScope, dwellingId))
        ? await villageCodeOf(c.env.DB, dwellingId)
        : null;
    if (!dwellingId || !villageCode) {
      return { refusal: { ...DWELLING_NOT_FOUND, target: dwellingId } };
    }
    return { dwellingId, villageCode, created: null };
  }
  if (!(await exists(c.env.DB, 'village', choice.villageCode))) {
    return {
      refusal: {
        code: 'VILLAGE_NOT_FOUND',
        message: 'The village is not in master data',
        status: 422,
      },
    };
  }
  return { dwellingId: c.var.newId(), villageCode: choice.villageCode, created: choice };
}

/**
 * What a new Dwelling writes: the Dwelling, its first address, and a Data Quality
 * Review item when its village does not match its location. An existing one writes nothing.
 */
export function createdDwellingStatements(
  c: Context<AppEnv>,
  dwelling: SettledDwelling,
  recorded: Recorded,
): D1PreparedStatement[] {
  if (!dwelling.created) return [];
  return [
    ...newDwellingStatements(c.env.DB, dwelling.dwellingId, dwelling.created, recorded),
    ...villageCheckStatements(
      c.env.DB,
      c.var.configuration.subdistrictBoundaries,
      {
        id: dwelling.dwellingId,
        addressVersion: FIRST_ADDRESS_VERSION,
        villageCode: dwelling.created.villageCode,
        location: dwelling.created.location,
      },
      { itemId: c.var.newId(), at: recorded.at, by: recorded.by },
    ),
  ];
}
