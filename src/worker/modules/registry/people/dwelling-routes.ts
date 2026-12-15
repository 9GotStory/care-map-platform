import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { DWELLING_CORRECTED, REGISTRY_MODULE } from '@shared/modules/registry';
import {
  dwellingCorrectionSchema,
  dwellingsQuerySchema,
  positionOf,
  type DwellingLocation,
} from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { exists } from '../master-data/master-data-repository';
import { DWELLING_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { addressView } from './address-view';
import { DWELLING_NOT_FOUND } from './dwelling-choice';
import { dwellingDetails, dwellingInReach, dwellingsInVillage } from './dwelling-repository';
import { addressVersionStatement, locationOf } from './person-repository';
import { DECIDE, mayDecide } from '../work-items/decision';
import { dwellingItemResolved } from '../work-items/dwelling-item';
import { DECISION_REFUSALS, findItem, hasItemAbout } from '../work-items/work-item-repository';
import { villageCheckStatements } from './village-check';

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});

/** The actions Dwelling work records in the Audit Log. */
const ACTION = {
  list: action(DWELLING_ACTIONS.list),
  read: action(DWELLING_ACTIONS.read),
  correct: action(DWELLING_ACTIONS.correct),
} satisfies Record<string, AuditedAction>;

function sameLocation(a: DwellingLocation, b: DwellingLocation): boolean {
  const [one, other] = [positionOf(a), positionOf(b)];
  return (
    a.state === b.state &&
    one?.latitude === other?.latitude &&
    one?.longitude === other?.longitude &&
    (a.state === 'verified' ? a.accuracyMeters : null) ===
      (b.state === 'verified' ? b.accuracyMeters : null)
  );
}

/**
 * Who lives at the Dwelling now, as an opaque token: a digest of their Person IDs,
 * so a correction confirmed for one set of residents is never saved for another,
 * even of the same size, and no Person ID reaches the browser.
 */
async function residentsSeenOf(livingIds: string[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode([...livingIds].sort().join('\n')),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/**
 * The Dwelling a handle names, when it is in reach of the caller's Organization Scope, or
 * when the caller decides items and one was raised about it: a house nobody lives in any
 * more is still corrected to resolve its item (#55).
 */
async function dwellingInView(c: Context<AppEnv>) {
  const dwellingId = await c.var.handles.resolve('dwelling', c.req.param('handle') ?? '');
  const details =
    dwellingId &&
    ((await dwellingInReach(c.env.DB, c.var.organizationScope, dwellingId)) ||
      (mayDecide(c) && (await hasItemAbout(c.env.DB, dwellingId))))
      ? await dwellingDetails(c.env.DB, c.var.organizationScope, dwellingId)
      : null;
  return { dwellingId, details };
}

/**
 * The Dwellings a registration or Relocation chooses from (#1 story 81): one house
 * is one place. Addresses and requests carry session-bound handles, never a
 * Dwelling ID (BEH-051).
 */
export const dwellingRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.list, ACTION.list, [
      'identity',
      'residence',
    ]),
    checkedQuery(dwellingsQuerySchema, ACTION.list),
    zValidator('query', dwellingsQuerySchema),
    async (c) => {
      const { village } = c.req.valid('query');
      const rows = await dwellingsInVillage(c.env.DB, c.var.organizationScope, village);
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...ACTION.list,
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
    requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.read, ACTION.read, [
      'identity',
      'residence',
    ]),
    async (c) => {
      const { dwellingId, details } = await dwellingInView(c);
      if (!dwellingId || !details) {
        return refuse(c, ACTION.read, { ...DWELLING_NOT_FOUND, target: dwellingId });
      }
      await c.var.audit.record({ ...ACTION.read, outcome: 'granted', targetReference: dwellingId });
      c.header('Cache-Control', 'no-store');
      return c.json({
        dwelling: {
          ...addressView(details.address),
          residents: details.residents,
          othersCount: details.othersCount,
          residentsSeen: await residentsSeenOf(details.livingIds),
        },
      });
    },
  )
  .post(
    '/:handle/correction',
    // Correcting the house takes seeing who lives there: the same fields as reading it.
    requirePermission(REGISTRY_PERMISSIONS, DWELLING_ACTIONS.correct, ACTION.correct, [
      'identity',
      'residence',
    ]),
    checkedBody(dwellingCorrectionSchema, ACTION.correct),
    zValidator('json', dwellingCorrectionSchema),
    async (c) => {
      const { dwellingId, details } = await dwellingInView(c);
      if (!dwellingId || !details) {
        return refuse(c, ACTION.correct, { ...DWELLING_NOT_FOUND, target: dwellingId });
      }
      const { resolves, ...correction } = c.req.valid('json');
      // Started from a Data Quality Review item, the correction is the office's decision on it too.
      const decision =
        resolves &&
        (await dwellingItemResolved(
          c,
          { id: dwellingId, addressVersion: details.address.version },
          resolves,
        ));
      if (decision && 'refusal' in decision) return refuse(c, DECIDE, decision.refusal);
      // Shown one set of residents and confirmed for them: a change since then is said, not passed over.
      if (correction.residentsSeen !== (await residentsSeenOf(details.livingIds))) {
        return refuse(c, ACTION.correct, {
          code: 'RESIDENTS_CHANGED',
          message: 'Who lives at the Dwelling changed since it was shown',
          status: 409,
          target: dwellingId,
        });
      }
      if (!(await exists(c.env.DB, 'village', correction.villageCode))) {
        return refuse(c, ACTION.correct, {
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
        return refuse(c, ACTION.correct, {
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
      const raisedId = c.var.newId();
      await commitChange(c.env.DB, {
        changes: [
          // Before the check below, so that what it questions next is a new item.
          ...(decision ? [decision.statement(version, recorded)] : []),
          // The corrected village is checked against the location again; it never decides one.
          ...villageCheckStatements(
            c.env.DB,
            c.var.configuration.subdistrictBoundaries,
            { id: dwellingId, addressVersion: version, ...corrected },
            { itemId: raisedId, at: recorded.at, by: recorded.by },
          ),
          // Last, for the event below describes it.
          addressVersionStatement(c.env.DB, dwellingId, version, corrected, recorded),
        ],
        events: [
          c.var.outbox.event({
            ...DWELLING_CORRECTED,
            aggregateId: dwellingId,
            aggregateVersion: version,
            payload: {},
          }),
          ...(decision ? [decision.event] : []),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.correct, outcome: 'granted', targetReference: dwellingId },
        alsoEntries: decision ? [decision.entry] : [],
        refusals: DECISION_REFUSALS,
      });
      // Raised again while the corrected values still disagree, unless they were confirmed before.
      const raisedAgain = (await findItem(c.env.DB, raisedId)) !== null;
      return c.json({ corrected: true as const, raisedAgain });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type DwellingRoutes = typeof dwellingRoutes;
