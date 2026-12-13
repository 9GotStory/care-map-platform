import { Hono } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { listServiceUnits, listSubdistricts } from '../master-data/master-data-repository';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';

/**
 * The master data registration chooses from (#9, #12): the subdistricts and
 * villages of the Geographic Scope and the Service Units. Offered to whoever may
 * register. It holds no personal data, so only refusals are recorded.
 */
export const registrationOptionsRoutes = new Hono<AppEnv>().get(
  '/',
  requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.register, {
    moduleId: REGISTRY_MODULE.moduleId,
    action: 'registration-options.read',
  }),
  async (c) => {
    const [subdistricts, serviceUnits] = await Promise.all([
      listSubdistricts(c.env.DB),
      listServiceUnits(c.env.DB),
    ]);
    return c.json({
      subdistricts,
      serviceUnits: serviceUnits.map(({ serviceUnitId, name, kind }) => ({
        serviceUnitId,
        name,
        kind,
      })),
    });
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type RegistrationOptionsRoutes = typeof registrationOptionsRoutes;
