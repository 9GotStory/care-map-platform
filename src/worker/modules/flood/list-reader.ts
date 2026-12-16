import type { AuthorizationContext } from '../../platform/authorization/authorization';
import type { RegistryContract } from '../registry/public-contract';

/** Who a list is read for, and from where: one request's reach, and no further. */
export interface ListReader {
  db: D1Database;
  registry: RegistryContract;
  context: AuthorizationContext;
}
