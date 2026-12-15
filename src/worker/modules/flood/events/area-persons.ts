import type { AuthorizationContext } from '../../../platform/authorization/authorization';
import { CONTRACT_LIMIT, type RegistryContract } from '../../registry/public-contract';

/**
 * The Persons the registry holds as living in these villages whom this context reaches, as
 * many at a time as its contract answers for, so that each batch can be asked about whole.
 */
export async function* personsInArea(
  registry: RegistryContract,
  context: AuthorizationContext,
  villageCodes: readonly string[],
): AsyncGenerator<string[]> {
  for (let number = 1, hasMore = true; hasMore; number += 1) {
    const page = await registry.personsByArea(context, {
      villageCodes,
      page: { number, size: CONTRACT_LIMIT },
    });
    hasMore = page.hasMore;
    yield page.personIds;
  }
}
