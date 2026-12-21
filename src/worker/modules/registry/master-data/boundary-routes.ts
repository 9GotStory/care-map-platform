import { Hono } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { listSubdistricts } from './master-data-repository';

/**
 * The self-hosted subdistrict boundaries (#32; ADR-0031, ADR-0032), each with its name in
 * master data, null where it has none: what every map is drawn on, until OI-35 chooses a
 * provider. For whoever lists people. It holds no personal data, so only refusals are recorded.
 */
export const boundaryRoutes = new Hono<AppEnv>().get(
  '/',
  requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.list, {
    moduleId: REGISTRY_MODULE.moduleId,
    action: 'boundaries.read',
  }),
  async (c) => {
    const subdistricts = await listSubdistricts(c.env.DB);
    const nameOf = new Map(subdistricts.map(({ code, name }) => [code, name]));
    return c.json({
      subdistricts: Object.entries(c.var.configuration.subdistrictBoundaries).map(
        ([code, boundary]) => ({ code, name: nameOf.get(code) ?? null, boundary }),
      ),
    });
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type BoundaryRoutes = typeof boundaryRoutes;
