import type { Context } from 'hono';
import type { DwellingChoice, NewDwelling } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import type { RegistryWriter } from '../registry-writer';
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

/** A Dwelling that exists, by its ID (null when what named it leads nowhere), or a new one. */
export type DwellingToSettle = { dwellingId: string | null } | NewDwelling;

/** The same choice as a request made it, with the Dwelling its session-bound handle names. */
export const dwellingNamedIn = async (
  c: Context<AppEnv>,
  choice: DwellingChoice,
): Promise<DwellingToSettle> =>
  'handle' in choice
    ? { dwellingId: (await c.var.handles.resolve('dwelling', choice.handle)) ?? null }
    : choice;

/**
 * Settles a Dwelling choice (#1 story 81): an existing Dwelling, in
 * reach only through someone in scope living there now; or a new one, whose
 * village must be in master data.
 */
export async function settleDwelling(
  { db, organizationScope, newId }: RegistryWriter,
  choice: DwellingToSettle,
): Promise<SettledDwelling | { refusal: Refusal }> {
  if ('dwellingId' in choice) {
    const { dwellingId } = choice;
    const villageCode =
      dwellingId && (await dwellingInReach(db, organizationScope, dwellingId))
        ? await villageCodeOf(db, dwellingId)
        : null;
    if (!dwellingId || !villageCode) {
      return { refusal: { ...DWELLING_NOT_FOUND, target: dwellingId ?? undefined } };
    }
    return { dwellingId, villageCode, created: null };
  }
  if (!(await exists(db, 'village', choice.villageCode))) {
    return {
      refusal: {
        code: 'VILLAGE_NOT_FOUND',
        message: 'The village is not in master data',
        status: 422,
      },
    };
  }
  return { dwellingId: newId(), villageCode: choice.villageCode, created: choice };
}

/**
 * What a new Dwelling writes: the Dwelling, its first address, and a Data Quality
 * Review item when its village does not match its location. An existing one writes nothing.
 */
export function createdDwellingStatements(
  { db, subdistrictBoundaries, newId }: RegistryWriter,
  dwelling: SettledDwelling,
  recorded: Recorded,
): D1PreparedStatement[] {
  if (!dwelling.created) return [];
  return [
    ...newDwellingStatements(db, dwelling.dwellingId, dwelling.created, recorded),
    ...villageCheckStatements(
      db,
      subdistrictBoundaries,
      {
        id: dwelling.dwellingId,
        addressVersion: FIRST_ADDRESS_VERSION,
        villageCode: dwelling.created.villageCode,
        location: dwelling.created.location,
      },
      { itemId: newId(), at: recorded.at, by: recorded.by },
    ),
  ];
}
