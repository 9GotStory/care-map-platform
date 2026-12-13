import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import {
  addServiceUnitSchema,
  addSubdistrictSchema,
  addVillageSchema,
  correctServiceUnitSchema,
  renameSchema,
  serviceUnitIdSchema,
  setServiceAreaSchema,
  subdistrictCodeSchema,
  villageCode,
  villageCodeSchema,
} from '@shared/schemas/master-data';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { isSystemAdministrator } from '../../../platform/accounts/access-model';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import {
  addServiceUnitStatement,
  addSubdistrictStatement,
  addVillageStatement,
  correctServiceUnitStatement,
  listServiceUnits,
  listSubdistricts,
  renameSubdistrictStatement,
  renameVillageStatement,
  serviceUnitExists,
  setServiceAreaStatements,
  subdistrictExists,
  unknownVillages,
  villageExists,
} from './master-data-repository';

/** The actions master data maintenance records in the Audit Log. */
const ACTION = {
  read: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.read' },
  addSubdistrict: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.subdistrict.add' },
  renameSubdistrict: {
    moduleId: REGISTRY_MODULE.moduleId,
    action: 'master-data.subdistrict.rename',
  },
  addVillage: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.village.add' },
  renameVillage: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.village.rename' },
  addServiceUnit: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.service-unit.add' },
  correctServiceUnit: {
    moduleId: REGISTRY_MODULE.moduleId,
    action: 'master-data.service-unit.correct',
  },
  setServiceArea: { moduleId: REGISTRY_MODULE.moduleId, action: 'master-data.service-area.set' },
} satisfies Record<string, AuditedAction>;

const SUBDISTRICT_EXISTS: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_subdistrict\.code/,
  code: 'SUBDISTRICT_EXISTS',
  message: 'A subdistrict with this code is already in master data',
};

const VILLAGE_EXISTS: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_village\.code/,
  code: 'VILLAGE_EXISTS',
  message: 'This subdistrict already has a village with this number',
};

const SERVICE_UNIT_EXISTS: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_service_unit\.service_unit_id/,
  code: 'SERVICE_UNIT_EXISTS',
  message: 'A Service Unit with this ID is already in master data',
};

/** A subdistrict code from the address, only when well formed; nothing else reaches the Audit Log. */
function subdistrictTarget(c: Context<AppEnv>): string | undefined {
  const param = c.req.param('code');
  return subdistrictCodeSchema.safeParse(param).success ? param : undefined;
}

/** A village code from the address, only when well formed; nothing else reaches the Audit Log. */
function villageTarget(c: Context<AppEnv>): string | undefined {
  const param = c.req.param('code');
  return villageCodeSchema.safeParse(param).success ? param : undefined;
}

/** A Service Unit ID from the address, only when well formed; nothing else reaches the Audit Log. */
function serviceUnitTarget(c: Context<AppEnv>): string | undefined {
  const param = c.req.param('serviceUnitId');
  return serviceUnitIdSchema.safeParse(param).success ? param : undefined;
}

/**
 * Master data is maintained by a System Administrator only (#1, OI-52). Checked
 * before the request is read, so every refusal is recorded, malformed or not.
 */
const requireSystemAdministrator = (action: AuditedAction) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!isSystemAdministrator(c.var.account)) {
      return refuse(c, action, {
        code: 'FORBIDDEN',
        message: 'Only a System Administrator maintains master data',
        status: 403,
      });
    }
    await next();
    return undefined;
  });

/**
 * The registry's application service for its master data (ADR-0032; #9): the
 * subdistricts and villages of the Geographic Scope, Service Units and Service Areas.
 */
export const masterDataRoutes = new Hono<AppEnv>()
  .get('/', requireSystemAdministrator(ACTION.read), async (c) => {
    return c.json({
      geographicScope: c.var.configuration.geographicScope,
      subdistricts: await listSubdistricts(c.env.DB),
      serviceUnits: await listServiceUnits(c.env.DB),
    });
  })
  .post(
    '/subdistricts',
    requireSystemAdministrator(ACTION.addSubdistrict),
    checkedBody(addSubdistrictSchema, ACTION.addSubdistrict),
    zValidator('json', addSubdistrictSchema),
    async (c) => {
      const subdistrict = c.req.valid('json');
      const { district } = c.var.configuration.geographicScope;
      if (!subdistrict.code.startsWith(district)) {
        return refuse(c, ACTION.addSubdistrict, {
          code: 'OUTSIDE_GEOGRAPHIC_SCOPE',
          message: `A subdistrict must be in district ${district}, which this deployment serves`,
          status: 422,
          target: subdistrict.code,
        });
      }
      await commitChange(c.env.DB, {
        changes: [addSubdistrictStatement(c.env.DB, subdistrict)],
        audit: c.var.audit,
        refusals: [SUBDISTRICT_EXISTS],
        entry: { ...ACTION.addSubdistrict, outcome: 'granted', targetReference: subdistrict.code },
      });
      return c.json({ code: subdistrict.code }, 201);
    },
  )
  .put(
    '/subdistricts/:code',
    requireSystemAdministrator(ACTION.renameSubdistrict),
    checkedBody(renameSchema, ACTION.renameSubdistrict, subdistrictTarget),
    zValidator('json', renameSchema),
    async (c) => {
      const code = subdistrictTarget(c);
      if (code === undefined || !(await subdistrictExists(c.env.DB, code))) {
        return refuse(c, ACTION.renameSubdistrict, {
          code: 'SUBDISTRICT_NOT_FOUND',
          message: 'No subdistrict with this code is in master data',
          status: 404,
          target: code,
        });
      }
      const { name } = c.req.valid('json');
      await commitChange(c.env.DB, {
        changes: [renameSubdistrictStatement(c.env.DB, code, name)],
        audit: c.var.audit,
        entry: { ...ACTION.renameSubdistrict, outcome: 'granted', targetReference: code },
      });
      return c.json({ code });
    },
  )
  .post(
    '/villages',
    requireSystemAdministrator(ACTION.addVillage),
    checkedBody(addVillageSchema, ACTION.addVillage),
    zValidator('json', addVillageSchema),
    async (c) => {
      const village = c.req.valid('json');
      const code = villageCode(village);
      if (!(await subdistrictExists(c.env.DB, village.subdistrictCode))) {
        return refuse(c, ACTION.addVillage, {
          code: 'SUBDISTRICT_NOT_FOUND',
          message: 'No subdistrict with this code is in master data',
          status: 422,
          target: code,
        });
      }
      await commitChange(c.env.DB, {
        changes: [addVillageStatement(c.env.DB, village)],
        audit: c.var.audit,
        refusals: [VILLAGE_EXISTS],
        entry: { ...ACTION.addVillage, outcome: 'granted', targetReference: code },
      });
      return c.json({ code }, 201);
    },
  )
  .put(
    '/villages/:code',
    requireSystemAdministrator(ACTION.renameVillage),
    checkedBody(renameSchema, ACTION.renameVillage, villageTarget),
    zValidator('json', renameSchema),
    async (c) => {
      const code = villageTarget(c);
      if (code === undefined || !(await villageExists(c.env.DB, code))) {
        return refuse(c, ACTION.renameVillage, {
          code: 'VILLAGE_NOT_FOUND',
          message: 'No village with this code is in master data',
          status: 404,
          target: code,
        });
      }
      const { name } = c.req.valid('json');
      await commitChange(c.env.DB, {
        changes: [renameVillageStatement(c.env.DB, code, name)],
        audit: c.var.audit,
        entry: { ...ACTION.renameVillage, outcome: 'granted', targetReference: code },
      });
      return c.json({ code });
    },
  )
  .post(
    '/service-units',
    requireSystemAdministrator(ACTION.addServiceUnit),
    checkedBody(addServiceUnitSchema, ACTION.addServiceUnit),
    zValidator('json', addServiceUnitSchema),
    async (c) => {
      const unit = c.req.valid('json');
      await commitChange(c.env.DB, {
        changes: [addServiceUnitStatement(c.env.DB, unit)],
        audit: c.var.audit,
        refusals: [SERVICE_UNIT_EXISTS],
        entry: {
          ...ACTION.addServiceUnit,
          outcome: 'granted',
          targetReference: unit.serviceUnitId,
        },
      });
      return c.json({ serviceUnitId: unit.serviceUnitId }, 201);
    },
  )
  .put(
    '/service-units/:serviceUnitId',
    requireSystemAdministrator(ACTION.correctServiceUnit),
    checkedBody(correctServiceUnitSchema, ACTION.correctServiceUnit, serviceUnitTarget),
    zValidator('json', correctServiceUnitSchema),
    async (c) => {
      const serviceUnitId = serviceUnitTarget(c);
      if (serviceUnitId === undefined || !(await serviceUnitExists(c.env.DB, serviceUnitId))) {
        return refuse(c, ACTION.correctServiceUnit, {
          code: 'SERVICE_UNIT_NOT_FOUND',
          message: 'No Service Unit with this ID is in master data',
          status: 404,
          target: serviceUnitId,
        });
      }
      await commitChange(c.env.DB, {
        changes: [correctServiceUnitStatement(c.env.DB, serviceUnitId, c.req.valid('json'))],
        audit: c.var.audit,
        entry: { ...ACTION.correctServiceUnit, outcome: 'granted', targetReference: serviceUnitId },
      });
      return c.json({ serviceUnitId });
    },
  )
  .put(
    '/service-units/:serviceUnitId/service-area',
    requireSystemAdministrator(ACTION.setServiceArea),
    checkedBody(setServiceAreaSchema, ACTION.setServiceArea, serviceUnitTarget),
    zValidator('json', setServiceAreaSchema),
    async (c) => {
      const serviceUnitId = serviceUnitTarget(c);
      if (serviceUnitId === undefined || !(await serviceUnitExists(c.env.DB, serviceUnitId))) {
        return refuse(c, ACTION.setServiceArea, {
          code: 'SERVICE_UNIT_NOT_FOUND',
          message: 'No Service Unit with this ID is in master data',
          status: 404,
          target: serviceUnitId,
        });
      }
      const { villageCodes } = c.req.valid('json');
      if ((await unknownVillages(c.env.DB, villageCodes)).length > 0) {
        return refuse(c, ACTION.setServiceArea, {
          code: 'VILLAGE_NOT_FOUND',
          message: 'A Service Area may list only villages in master data',
          status: 422,
          target: serviceUnitId,
        });
      }
      await commitChange(c.env.DB, {
        changes: setServiceAreaStatements(c.env.DB, serviceUnitId, villageCodes),
        audit: c.var.audit,
        entry: { ...ACTION.setServiceArea, outcome: 'granted', targetReference: serviceUnitId },
      });
      return c.json({ serviceUnitId, serviceArea: [...villageCodes].sort() });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type MasterDataRoutes = typeof masterDataRoutes;
