import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { dwellingsQuerySchema } from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedQuery } from '../../../platform/http/refusal';
import { DWELLING_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { dwellingsInVillage } from './dwelling-repository';

const LIST: AuditedAction = { moduleId: REGISTRY_MODULE.moduleId, action: DWELLING_ACTIONS.list };

/**
 * The Dwellings a registration or Relocation chooses from (#1 story 81): one house
 * is one place. Addresses and requests carry session-bound handles, never a
 * Dwelling ID (BEH-051).
 */
export const dwellingRoutes = new Hono<AppEnv>().get(
  '/',
  requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.list, LIST, ['identity', 'residence']),
  checkedQuery(dwellingsQuerySchema, LIST),
  zValidator('query', dwellingsQuerySchema),
  async (c) => {
    const { village } = c.req.valid('query');
    const rows = await dwellingsInVillage(c.env.DB, c.var.organizationScope, village);
    // A list read records the list, its filters and the count, before anything is returned.
    await c.var.audit.record({
      ...LIST,
      outcome: 'granted',
      details: { list: 'dwellings', filters: { village }, resultCount: rows.length },
    });
    const dwellings = await Promise.all(
      rows.map(async (row) => ({
        handle: await c.var.handles.issue('dwelling', row.dwellingId),
        houseNumber: row.houseNumber,
        location: row.locationState,
        residents: row.residents,
      })),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ dwellings });
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type DwellingRoutes = typeof dwellingRoutes;
