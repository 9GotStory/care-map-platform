import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { z } from 'zod';
import { MASTER_DATA_CHANGED, REGISTRY_MODULE } from '@shared/modules/registry';
import {
  addServiceUnitSchema,
  addSubdistrictSchema,
  addVillageSchema,
  correctServiceUnitSchema,
  MASTER_DATA_CODE_SCHEMA,
  MASTER_DATA_KINDS,
  renameSchema,
  setServiceAreaSchema,
  villageCode,
  type MasterDataKind,
} from '@shared/schemas/master-data';
import { isSystemAdministrator } from '../../../platform/accounts/access-model';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { isInDistrict } from '../../../platform/geography/subdistrict-boundaries';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import {
  addServiceUnitStatements,
  addSubdistrictStatements,
  addVillageStatements,
  exists,
  history,
  latestVersion,
  listServiceUnits,
  listSubdistricts,
  serviceAreaVersionStatements,
  serviceUnitVersionStatement,
  subdistrictVersionStatement,
  unknownVillages,
  villageVersionStatement,
  type Recorded,
} from './master-data-repository';

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: `master-data.${name}`,
});

/** The actions master data maintenance records in the Audit Log. */
const ACTION = {
  read: action('read'),
  addSubdistrict: action('subdistrict.add'),
  renameSubdistrict: action('subdistrict.rename'),
  addVillage: action('village.add'),
  renameVillage: action('village.rename'),
  addServiceUnit: action('service-unit.add'),
  correctServiceUnit: action('service-unit.correct'),
  setServiceArea: action('service-area.set'),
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

/** Another change to the same thing landed first; this one is not applied. */
const CHANGED_MEANWHILE: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_\w+_version\./,
  code: 'CHANGED_MEANWHILE',
  message: 'This was changed while the change was being made; check it and try again',
};

const SERVICE_UNIT_NOT_FOUND: Omit<Refusal, 'target'> = {
  code: 'SERVICE_UNIT_NOT_FOUND',
  message: 'No Service Unit with this ID is in master data',
  status: 404,
};

/** The refusal for a thing that is not in master data, by kind. */
const NOT_FOUND: Record<MasterDataKind, Omit<Refusal, 'target'>> = {
  subdistrict: {
    code: 'SUBDISTRICT_NOT_FOUND',
    message: 'No subdistrict with this code is in master data',
    status: 404,
  },
  village: {
    code: 'VILLAGE_NOT_FOUND',
    message: 'No village with this code is in master data',
    status: 404,
  },
  'service-unit': SERVICE_UNIT_NOT_FOUND,
  'service-area': SERVICE_UNIT_NOT_FOUND,
};

/** A code from the address, only when well formed; nothing else reaches the Audit Log. */
const targetOf =
  (param: string, schema: z.ZodString) =>
  (c: Context<AppEnv>): string | undefined => {
    const value = c.req.param(param);
    return schema.safeParse(value).success ? value : undefined;
  };

const subdistrictTarget = targetOf('code', MASTER_DATA_CODE_SCHEMA.subdistrict);
const villageTarget = targetOf('code', MASTER_DATA_CODE_SCHEMA.village);
const serviceUnitTarget = targetOf('serviceUnitId', MASTER_DATA_CODE_SCHEMA['service-unit']);

/**
 * Master data is maintained by a System Administrator only (#1, OI-52). Checked
 * before the request is read, so every refusal is recorded, malformed or not.
 */
const requireSystemAdministrator = (audited: AuditedAction) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!isSystemAdministrator(c.var.account)) {
      return refuse(c, audited, {
        code: 'FORBIDDEN',
        message: 'Only a System Administrator maintains master data',
        status: 403,
      });
    }
    await next();
    return undefined;
  });

/** Refuses an address whose code is malformed, before the request is read (as accounts do). */
const requireWellFormed = (
  audited: AuditedAction,
  target: (c: Context<AppEnv>) => string | undefined,
) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (target(c) === undefined) return malformed(c, audited);
    await next();
    return undefined;
  });

function malformed(c: Context<AppEnv>, audited: AuditedAction) {
  return refuse(c, audited, {
    code: 'VALIDATION_ERROR',
    message: 'Invalid code in the address',
    status: 400,
  });
}

/** Who is making this change, and when; it takes effect when it is recorded. */
const recordedBy = (c: Context<AppEnv>): Recorded => ({
  at: new Date(c.var.now()).toISOString(),
  by: c.var.account.userId,
});

/**
 * Refuses a change to something that is not in master data, or else gives the
 * number its next version will have.
 */
async function nextVersion(
  c: Context<AppEnv>,
  kind: MasterDataKind,
  audited: AuditedAction,
  id: string | undefined,
) {
  if (id === undefined || !(await exists(c.env.DB, kind, id))) {
    return { refused: await refuse(c, audited, { ...NOT_FOUND[kind], target: id }) };
  }
  return { id, version: (await latestVersion(c.env.DB, kind, id)) + 1 };
}

/** One master data change: what it records, as which version of which thing. */
interface MasterDataChange {
  audited: AuditedAction;
  kind: MasterDataKind;
  id: string;
  version: number;
  changes: D1PreparedStatement[];
  refusals: ExpectedRefusal[];
}

/**
 * Commits a master data change with its audit entry and its Domain Event, in one
 * batch (ADR-0013, ADR-0029). The event names the kind in its payload, and the code and the
 * version as its aggregate: a Service Unit's ID is typed by a person, and no payload takes text.
 */
function commit(c: Context<AppEnv>, change: MasterDataChange) {
  const { audited, kind, id, version, changes, refusals } = change;
  return commitChange(c.env.DB, {
    changes,
    events: [
      c.var.outbox.event({
        ...MASTER_DATA_CHANGED,
        aggregateId: `${kind}:${id}`,
        aggregateVersion: version,
        payload: { kind },
      }),
    ],
    audit: c.var.audit,
    refusals,
    entry: { ...audited, outcome: 'granted', targetReference: id },
  });
}

/**
 * The registry's application service for its master data (ADR-0032; #9): the
 * subdistricts and villages of the Geographic Scope, Service Units and Service
 * Areas, each kept with its history. Reads hold no personal data, so only their
 * refusals are recorded in the Audit Log.
 */
export const masterDataRoutes = new Hono<AppEnv>()
  .get('/', requireSystemAdministrator(ACTION.read), async (c) => {
    return c.json({
      geographicScope: c.var.configuration.geographicScope,
      subdistricts: await listSubdistricts(c.env.DB),
      serviceUnits: await listServiceUnits(c.env.DB),
    });
  })
  .get('/history/:kind/:id', requireSystemAdministrator(ACTION.read), async (c) => {
    const kind = MASTER_DATA_KINDS.find((known) => known === c.req.param('kind'));
    if (kind === undefined) {
      return refuse(c, ACTION.read, {
        code: 'NOT_FOUND',
        message: 'There is no such kind of master data',
        status: 404,
      });
    }
    const id = targetOf('id', MASTER_DATA_CODE_SCHEMA[kind])(c);
    if (id === undefined) return malformed(c, ACTION.read);
    if (!(await exists(c.env.DB, kind, id))) {
      return refuse(c, ACTION.read, { ...NOT_FOUND[kind], target: id });
    }
    return c.json({ kind, id, versions: await history(c.env.DB, kind, id) });
  })
  .post(
    '/subdistricts',
    requireSystemAdministrator(ACTION.addSubdistrict),
    checkedBody(addSubdistrictSchema, ACTION.addSubdistrict),
    zValidator('json', addSubdistrictSchema),
    async (c) => {
      const { code, name } = c.req.valid('json');
      const { district } = c.var.configuration.geographicScope;
      if (!isInDistrict(code, district)) {
        return refuse(c, ACTION.addSubdistrict, {
          code: 'OUTSIDE_GEOGRAPHIC_SCOPE',
          message: `A subdistrict must be in district ${district}, which this deployment serves`,
          status: 422,
          target: code,
        });
      }
      await commit(c, {
        audited: ACTION.addSubdistrict,
        kind: 'subdistrict',
        id: code,
        version: 1,
        changes: addSubdistrictStatements(c.env.DB, code, name, recordedBy(c)),
        refusals: [SUBDISTRICT_EXISTS],
      });
      return c.json({ code }, 201);
    },
  )
  .put(
    '/subdistricts/:code',
    requireSystemAdministrator(ACTION.renameSubdistrict),
    requireWellFormed(ACTION.renameSubdistrict, subdistrictTarget),
    checkedBody(renameSchema, ACTION.renameSubdistrict, subdistrictTarget),
    zValidator('json', renameSchema),
    async (c) => {
      const next = await nextVersion(
        c,
        'subdistrict',
        ACTION.renameSubdistrict,
        subdistrictTarget(c),
      );
      if ('refused' in next) return next.refused;
      const { name } = c.req.valid('json');
      await commit(c, {
        audited: ACTION.renameSubdistrict,
        kind: 'subdistrict',
        ...next,
        changes: [
          subdistrictVersionStatement(c.env.DB, next.id, next.version, name, recordedBy(c)),
        ],
        refusals: [CHANGED_MEANWHILE],
      });
      return c.json({ code: next.id });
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
      if (!(await exists(c.env.DB, 'subdistrict', village.subdistrictCode))) {
        return refuse(c, ACTION.addVillage, {
          ...NOT_FOUND.subdistrict,
          status: 422,
          target: code,
        });
      }
      await commit(c, {
        audited: ACTION.addVillage,
        kind: 'village',
        id: code,
        version: 1,
        changes: addVillageStatements(c.env.DB, village, recordedBy(c)),
        refusals: [VILLAGE_EXISTS],
      });
      return c.json({ code }, 201);
    },
  )
  .put(
    '/villages/:code',
    requireSystemAdministrator(ACTION.renameVillage),
    requireWellFormed(ACTION.renameVillage, villageTarget),
    checkedBody(renameSchema, ACTION.renameVillage, villageTarget),
    zValidator('json', renameSchema),
    async (c) => {
      const next = await nextVersion(c, 'village', ACTION.renameVillage, villageTarget(c));
      if ('refused' in next) return next.refused;
      const { name } = c.req.valid('json');
      await commit(c, {
        audited: ACTION.renameVillage,
        kind: 'village',
        ...next,
        changes: [villageVersionStatement(c.env.DB, next.id, next.version, name, recordedBy(c))],
        refusals: [CHANGED_MEANWHILE],
      });
      return c.json({ code: next.id });
    },
  )
  .post(
    '/service-units',
    requireSystemAdministrator(ACTION.addServiceUnit),
    checkedBody(addServiceUnitSchema, ACTION.addServiceUnit),
    zValidator('json', addServiceUnitSchema),
    async (c) => {
      const { serviceUnitId, ...details } = c.req.valid('json');
      await commit(c, {
        audited: ACTION.addServiceUnit,
        kind: 'service-unit',
        id: serviceUnitId,
        version: 1,
        changes: addServiceUnitStatements(c.env.DB, serviceUnitId, details, recordedBy(c)),
        refusals: [SERVICE_UNIT_EXISTS],
      });
      return c.json({ serviceUnitId }, 201);
    },
  )
  .put(
    '/service-units/:serviceUnitId',
    requireSystemAdministrator(ACTION.correctServiceUnit),
    requireWellFormed(ACTION.correctServiceUnit, serviceUnitTarget),
    checkedBody(correctServiceUnitSchema, ACTION.correctServiceUnit, serviceUnitTarget),
    zValidator('json', correctServiceUnitSchema),
    async (c) => {
      const next = await nextVersion(
        c,
        'service-unit',
        ACTION.correctServiceUnit,
        serviceUnitTarget(c),
      );
      if ('refused' in next) return next.refused;
      await commit(c, {
        audited: ACTION.correctServiceUnit,
        kind: 'service-unit',
        ...next,
        changes: [
          serviceUnitVersionStatement(
            c.env.DB,
            next.id,
            next.version,
            c.req.valid('json'),
            recordedBy(c),
          ),
        ],
        refusals: [CHANGED_MEANWHILE],
      });
      return c.json({ serviceUnitId: next.id });
    },
  )
  .put(
    '/service-units/:serviceUnitId/service-area',
    requireSystemAdministrator(ACTION.setServiceArea),
    requireWellFormed(ACTION.setServiceArea, serviceUnitTarget),
    checkedBody(setServiceAreaSchema, ACTION.setServiceArea, serviceUnitTarget),
    zValidator('json', setServiceAreaSchema),
    async (c) => {
      const next = await nextVersion(
        c,
        'service-area',
        ACTION.setServiceArea,
        serviceUnitTarget(c),
      );
      if ('refused' in next) return next.refused;
      const { villageCodes } = c.req.valid('json');
      if ((await unknownVillages(c.env.DB, villageCodes)).length > 0) {
        return refuse(c, ACTION.setServiceArea, {
          code: 'VILLAGE_NOT_FOUND',
          message: 'A Service Area may list only villages in master data',
          status: 422,
          target: next.id,
        });
      }
      await commit(c, {
        audited: ACTION.setServiceArea,
        kind: 'service-area',
        ...next,
        changes: serviceAreaVersionStatements(
          c.env.DB,
          next.id,
          next.version,
          villageCodes,
          recordedBy(c),
        ),
        refusals: [CHANGED_MEANWHILE],
      });
      return c.json({ serviceUnitId: next.id, serviceArea: [...villageCodes].sort() });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type MasterDataRoutes = typeof masterDataRoutes;
