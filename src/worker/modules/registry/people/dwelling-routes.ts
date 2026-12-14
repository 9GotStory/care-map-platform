import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { DWELLING_CORRECTED, REGISTRY_MODULE } from '@shared/modules/registry';
import {
  dwellingCorrectionSchema,
  dwellingsQuerySchema,
  type DwellingLocation,
} from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { exists } from '../master-data/master-data-repository';
import { DWELLING_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { DWELLING_NOT_FOUND } from './dwelling-choice';
import {
  dwellingDetails,
  dwellingInReach,
  dwellingsInVillage,
  type DwellingAddressRow,
} from './dwelling-repository';
import { addressVersionStatement } from './person-repository';
import { villageCheckStatements } from './village-check';

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});
const LIST = action(DWELLING_ACTIONS.list);
const READ = action(DWELLING_ACTIONS.read);
const CORRECT = action(DWELLING_ACTIONS.correct);

/** The location an address version holds, as the shared schema states it. */
function locationOf(address: DwellingAddressRow): DwellingLocation {
  const { locationState, latitude, longitude, accuracyMeters } = address;
  if (locationState === 'none' || latitude === null || longitude === null) return { state: 'none' };
  if (locationState === 'unverified') return { state: 'unverified', latitude, longitude };
  return { state: 'verified', latitude, longitude, accuracyMeters: accuracyMeters ?? 0 };
}

const sameLocation = (a: DwellingLocation, b: DwellingLocation) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The Dwellings a registration or Relocation chooses from (#1 story 81): one house
 * is one place. Addresses and requests carry session-bound handles, never a
 * Dwelling ID (BEH-051).
 */
export const dwellingRoutes = new Hono<AppEnv>()
  .get(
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
  )
  .get(
    '/:handle',
    requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.read, READ, ['identity', 'residence']),
    async (c) => {
      const dwellingId = await c.var.handles.resolve('dwelling', c.req.param('handle'));
      const details =
        dwellingId && (await dwellingInReach(c.env.DB, c.var.organizationScope, dwellingId))
          ? await dwellingDetails(c.env.DB, c.var.organizationScope, dwellingId)
          : null;
      if (!dwellingId || !details) {
        return refuse(c, READ, { ...DWELLING_NOT_FOUND, target: dwellingId });
      }
      await c.var.audit.record({ ...READ, outcome: 'granted', targetReference: dwellingId });
      const { address } = details;
      c.header('Cache-Control', 'no-store');
      return c.json({
        dwelling: {
          houseNumber: address.houseNumber,
          village: {
            code: address.villageCode,
            villageNumber: address.villageNumber,
            name: address.villageName,
          },
          subdistrict: { code: address.subdistrictCode, name: address.subdistrictName },
          location: { state: address.locationState, accuracyMeters: address.accuracyMeters },
          residents: details.residents,
          othersCount: details.othersCount,
        },
      });
    },
  )
  .post(
    '/:handle/correction',
    requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.correct, CORRECT, ['residence']),
    checkedBody(dwellingCorrectionSchema, CORRECT),
    zValidator('json', dwellingCorrectionSchema),
    async (c) => {
      const dwellingId = await c.var.handles.resolve('dwelling', c.req.param('handle'));
      const details =
        dwellingId && (await dwellingInReach(c.env.DB, c.var.organizationScope, dwellingId))
          ? await dwellingDetails(c.env.DB, c.var.organizationScope, dwellingId)
          : null;
      if (!dwellingId || !details) {
        return refuse(c, CORRECT, { ...DWELLING_NOT_FOUND, target: dwellingId });
      }
      const correction = c.req.valid('json');
      // Shown one set of residents and confirmed for them: a change since then is said, not passed over.
      if (correction.residentCount !== details.residents.length + details.othersCount) {
        return refuse(c, CORRECT, {
          code: 'RESIDENTS_CHANGED',
          message: 'Who lives at the Dwelling changed since it was shown',
          status: 409,
          target: dwellingId,
        });
      }
      if (!(await exists(c.env.DB, 'village', correction.villageCode))) {
        return refuse(c, CORRECT, {
          code: 'VILLAGE_NOT_FOUND',
          message: 'The village is not in master data',
          status: 422,
        });
      }
      const { address } = details;
      const location = correction.location ?? locationOf(address);
      if (
        correction.houseNumber === address.houseNumber &&
        correction.villageCode === address.villageCode &&
        sameLocation(location, locationOf(address))
      ) {
        return refuse(c, CORRECT, {
          code: 'NOTHING_CHANGED',
          message: 'The correction changes nothing',
          status: 422,
          target: dwellingId,
        });
      }
      const version = address.version + 1;
      const recorded = {
        at: new Date(c.var.now()).toISOString(),
        by: c.var.account.userId,
        source: 'dwelling_correction',
      };
      const corrected = {
        houseNumber: correction.houseNumber,
        villageCode: correction.villageCode,
        location,
      };
      await commitChange(c.env.DB, {
        changes: [
          addressVersionStatement(c.env.DB, dwellingId, version, corrected, recorded),
          // The corrected village is checked against the location again; it never decides one.
          ...villageCheckStatements(
            c.env.DB,
            c.var.configuration.subdistrictBoundaries,
            { id: dwellingId, addressVersion: version, ...corrected },
            { itemId: c.var.newId(), at: recorded.at, by: recorded.by },
          ),
        ],
        events: [
          c.var.outbox.event({
            ...DWELLING_CORRECTED,
            aggregateId: dwellingId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...CORRECT, outcome: 'granted', targetReference: dwellingId },
      });
      return c.json({ corrected: true as const });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type DwellingRoutes = typeof dwellingRoutes;
