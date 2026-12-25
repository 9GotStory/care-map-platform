import type { Context } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import { registryContractOf, type ListReader } from '../registry/public-contract';

/** What an event's list is read with, for the account that asks. */
export const listReaderOf = (c: Context<AppEnv>): ListReader => ({
  db: c.env.DB,
  registry: registryContractOf(c),
  context: c.var.authorization,
});
