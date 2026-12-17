import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { PERSON_RELOCATED } from '@shared/modules/registry';
import { registerPersonSchema, relocationSchema } from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';
import { refuseAsPossibleDuplicate, wereShown } from '../duplicates/duplicate-detection';
import { peopleSearchRoutes } from '../duplicates/people-search-routes';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { writerOf } from '../registry-writer';
import { adlRoutes } from './adl-routes';
import { careNetworkRoutes } from './care-network-routes';
import { contactNumberRoutes } from './contact-number-routes';
import { deathCorrectionRoutes } from './death-correction-routes';
import { deathRoutes } from './death-routes';
import { deviceRoutes } from './device-routes';
import { createdDwellingStatements, dwellingNamedIn, settleDwelling } from './dwelling-choice';
import { inactiveRoutes } from './inactive-routes';
import { movedOutRoutes } from './moved-out-routes';
import { peopleListRoutes } from './people-list-routes';
import {
  activePersonOf,
  DECEASED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  PERSON_NOT_FOUND,
  registryAction,
} from './person-operation';
import { personPageOf } from './person-page';
import { findPerson, lastResidence, residenceStatement } from './person-repository';
import { registeredInErrorRoutes } from './registered-in-error-routes';
import { registerPerson } from './registration';
import { returnToActiveRoutes } from './return-to-active-routes';
import { transferRoutes } from './transfer-routes';

/** The actions Person work records in the Audit Log. */
const ACTION = {
  register: registryAction(PERSON_ACTIONS.register),
  read: registryAction(PERSON_ACTIONS.read),
  relocate: registryAction(PERSON_ACTIONS.relocate),
} satisfies Record<string, AuditedAction>;

/**
 * What registration writes and the person page shows: identity, the Dwelling, the
 * Primary Responsible Unit and the Dependency Level (Field-level Access, ADR-0009).
 */
const PERSON_PAGE_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/**
 * The registry's application service for Persons (ADR-0032; #12). Every request
 * is decided by the central authorization service; addresses and requests carry
 * session-bound handles, never a Person ID (BEH-051).
 */
export const personRoutes = new Hono<AppEnv>()
  .post(
    '/',
    requirePermission(
      REGISTRY_PERMISSIONS,
      PERSON_ACTIONS.register,
      ACTION.register,
      PERSON_PAGE_FIELDS,
    ),
    checkedBody(registerPersonSchema, ACTION.register),
    zValidator('json', registerPersonSchema),
    async (c) => {
      const { dwelling, registerAnyway, ...person } = c.req.valid('json');
      const result = await registerPerson(writerOf(c), {
        person: { ...person, dwelling: await dwellingNamedIn(c, dwelling) },
        wereShown: (matches) => wereShown(c, matches, registerAnyway?.seen),
        action: ACTION.register,
      });
      if ('refusal' in result) return refuse(c, ACTION.register, result.refusal);
      if ('possibleDuplicates' in result) {
        return refuseAsPossibleDuplicate(c, result.possibleDuplicates);
      }
      return c.json({ handle: await c.var.handles.issue('person', result.registered) }, 201);
    },
  )
  .get(
    '/:handle',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.read, ACTION.read, PERSON_PAGE_FIELDS),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle'));
      const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
      // A Person outside the scope is answered as none, but the attempt names them (BEH-006).
      if (!row) return refuse(c, ACTION.read, { ...PERSON_NOT_FOUND, target: personId });
      // A protected read is recorded before anything is returned (ADR-0029).
      await c.var.audit.record({
        ...ACTION.read,
        outcome: 'granted',
        targetReference: row.personId,
      });
      const person = await personPageOf(c, row);
      c.header('Cache-Control', 'no-store');
      return c.json({ person });
    },
  )
  .post(
    '/:handle/relocation',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.relocate, ACTION.relocate, [
      'residence',
    ]),
    checkedBody(relocationSchema, ACTION.relocate),
    zValidator('json', relocationSchema),
    async (c) => {
      const person = await activePersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.relocate, person.refusal);
      const { row } = person;
      // The one it follows: where they live now, or the last one a mistaken death ended (#21).
      const residence = await lastResidence(c.env.DB, row.personId);
      if (!residence) {
        return refuse(c, ACTION.relocate, { ...PERSON_NOT_FOUND, target: row.personId });
      }
      const relocation = c.req.valid('json');
      const writer = writerOf(c);
      const now = c.var.now();
      if (relocation.effectiveDate > todayInThailand(now)) {
        return refuse(c, ACTION.relocate, {
          code: 'FUTURE_DATE',
          message: 'Nothing is recorded as happening after today',
          status: 422,
        });
      }
      // A Residence cannot end before it began.
      if (relocation.effectiveDate < thaiDateOf(residence.endedFrom ?? residence.effectiveFrom)) {
        return refuse(c, ACTION.relocate, {
          code: 'BEFORE_CURRENT_RESIDENCE',
          message: 'A Relocation is dated on or after the current Residence began',
          status: 422,
        });
      }
      const dwelling = await settleDwelling(writer, await dwellingNamedIn(c, relocation.dwelling));
      if ('refusal' in dwelling) return refuse(c, ACTION.relocate, dwelling.refusal);
      if (residence.endedFrom === null && dwelling.dwellingId === residence.dwellingId) {
        return refuse(c, ACTION.relocate, {
          code: 'ALREADY_LIVES_THERE',
          message: 'The Person already lives at this Dwelling',
          status: 422,
        });
      }
      const version = residence.version + 1;
      const recorded = {
        at: new Date(now).toISOString(),
        by: c.var.account.userId,
        source: 'relocation',
      };
      await commitChange(c.env.DB, {
        changes: [
          ...createdDwellingStatements(writer, dwelling, recorded),
          // The next Residence ends the one before it; the Dwellings themselves do not change.
          residenceStatement(c.env.DB, row.personId, version, dwelling.dwellingId, {
            ...recorded,
            effectiveFrom: effectiveTimeOn(
              relocation.effectiveDate,
              now,
              residence.endedFrom ?? residence.effectiveFrom,
            ),
          }),
        ],
        events: [
          c.var.outbox.event({
            ...PERSON_RELOCATED,
            aggregateId: row.personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.relocate, outcome: 'granted', targetReference: row.personId },
        refusals: [DECEASED_MEANWHILE, NOT_ACTIVE_MEANWHILE],
      });
      return c.json({ relocated: true as const });
    },
  )
  .route('/', peopleListRoutes)
  .route('/', peopleSearchRoutes)
  .route('/:handle/adl-assessments', adlRoutes)
  .route('/:handle', transferRoutes)
  .route('/:handle', careNetworkRoutes)
  .route('/:handle', deviceRoutes)
  .route('/:handle', contactNumberRoutes)
  .route('/:handle', deathRoutes)
  .route('/:handle/death-correction', deathCorrectionRoutes)
  .route('/:handle/moved-out', movedOutRoutes)
  .route('/:handle', returnToActiveRoutes)
  .route('/:handle', inactiveRoutes)
  .route('/:handle/registered-in-error', registeredInErrorRoutes);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type PersonRoutes = typeof personRoutes;
