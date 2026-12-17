import { zValidator } from '@hono/zod-validator';
import { FLOOD_MODULE } from '@shared/modules/flood';
import { emergencyEnrollmentSchema } from '@shared/schemas/emergency-enrollment';
import { registerInEmergencySchema, type PossibleDuplicates } from '@shared/schemas/person';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { registryContractOf, type ListReader } from '../../registry/public-contract';
import { standingOnList } from '../event-list/event-list';
import { EVENT_NOT_FOUND, findFloodEvent, type ListedEventRow } from '../events/event-repository';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS, mayEnrolInEmergency } from '../permissions';
import { emergencyEnrollmentStatement } from './enrollment-repository';
import { foundPeopleView } from './found-people-view';

const ENROL = { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.enrolInEmergency };

/** Shown before anyone is registered, so it is recorded as what it is: a read, and no enrollment. */
const SHOW_POSSIBLE_DUPLICATES: AuditedAction = {
  moduleId: FLOOD_MODULE.moduleId,
  action: 'emergency-enrollment.view-possible-duplicates',
};

/** What it takes to find a Person, say whether they are on the list already, and register one. */
const ENROL_FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/** A closed event is read-only (Spec #2 story 88). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'Nobody is added to a closed Flood Event',
  status: 409,
} as const satisfies Refusal;

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND: Refusal = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
};

/** The list has them, whatever put them there: there is nobody to add. */
const ALREADY_ON_LIST = {
  code: 'ALREADY_ON_LIST',
  message: "This Person is on the event's list already",
  status: 409,
} as const satisfies Refusal;

/**
 * What the Audit Log holds when the Person themselves is why: never that they died, which those
 * who read the log may not be allowed to know (BEH-050).
 */
const NOT_ENROLLABLE = 'NOT_ENROLLABLE';

/** Neither is anyone to evacuate, so neither is ever on the list (Product Owner, #28). */
const PERSON_DECEASED: Refusal = {
  code: 'PERSON_DECEASED',
  message: 'A Deceased Person is not enrolled',
  status: 409,
  auditedAs: NOT_ENROLLABLE,
};
const REGISTERED_IN_ERROR: Refusal = {
  code: 'REGISTERED_IN_ERROR',
  message: 'A record Registered in Error is not enrolled',
  status: 409,
  auditedAs: NOT_ENROLLABLE,
};

/** The list holds only whoever lives in the area (Spec #2; Product Owner, 2026-12-17, #34). */
const OUTSIDE_AREA = {
  code: 'OUTSIDE_AREA',
  message: "Their Primary Residence is outside the event's area",
  status: 409,
} as const satisfies Refusal;

/** What the database refuses an enrollment for, when something else was saved first. */
const ENROLLMENT_REFUSALS: ExpectedRefusal[] = [
  { matches: /UNIQUE constraint failed: flood_enrollment\./, ...ALREADY_ON_LIST },
  { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
];

/** District Health Office Staff add someone only as an Event Coordinator (GLOSSARY). */
const requireEnroller = createMiddleware<AppEnv>(async (c, next) => {
  if (!mayEnrolInEmergency(c.var.account)) {
    return refuse(c, ENROL, {
      code: 'FORBIDDEN',
      message: 'The Event Coordinator permission is required',
      status: 403,
    });
  }
  await next();
  return undefined;
});

/** The event of the path while it is open, or the refusal. */
async function openEventOf(c: Context<AppEnv>): Promise<ListedEventRow | { refusal: Refusal }> {
  const event = await findFloodEvent(c.env.DB, c.req.param('eventId') ?? '');
  if (!event) return { refusal: EVENT_NOT_FOUND };
  return event.closedAt === null ? event : { refusal: { ...EVENT_CLOSED, target: event.eventId } };
}

const readerOf = (c: Context<AppEnv>): ListReader => ({
  db: c.env.DB,
  registry: registryContractOf(c),
  context: c.var.authorization,
});

/** What enrolling this Person in the event writes, alone or with their registration. */
const enrollment = (c: Context<AppEnv>, eventId: string, personId: string) => ({
  changes: [
    emergencyEnrollmentStatement(c.env.DB, {
      enrollmentId: c.var.newId(),
      personId,
      eventId,
      startedAt: new Date(c.var.now()).toISOString(),
      startedBy: c.var.account.userId,
    }),
  ],
  entry: { ...ENROL, outcome: 'granted' as const, targetReference: personId },
  refusals: ENROLLMENT_REFUSALS,
});

/**
 * Emergency Enrollment in a Flood Event (Spec #2 stories 67–73; GLOSSARY): of a Person already
 * in the registry, or of one registered with it. Neither writes a Domain Event: the Spec names
 * none, and no other Module turns on it.
 */
export const enrollmentRoutes = new Hono<AppEnv>()
  .post(
    '/:eventId/emergency-enrollments',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.enrolInEmergency, ENROL, ENROL_FIELDS),
    requireEnroller,
    checkedBody(emergencyEnrollmentSchema, ENROL),
    zValidator('json', emergencyEnrollmentSchema),
    async (c) => {
      const event = await openEventOf(c);
      if ('refusal' in event) return refuse(c, ENROL, event.refusal);
      const reader = readerOf(c);
      const named = await c.var.handles.resolve('person', c.req.valid('json').person);
      const [state] = await reader.registry.personStates(reader.context, {
        personIds: named ? [named] : [],
      });
      if (!state) return refuse(c, ENROL, { ...PERSON_NOT_FOUND, target: named });
      const { vitalStatus, registrationStatus } = state;
      // Recorded under the ID that stands, when the one named was merged away (BEH-018).
      const personId = state.aliasOf ?? state.personId;
      if (vitalStatus === 'deceased') {
        return refuse(c, ENROL, { ...PERSON_DECEASED, target: personId });
      }
      if (registrationStatus === 'registered_in_error') {
        return refuse(c, ENROL, { ...REGISTERED_IN_ERROR, target: personId });
      }
      if ((await standingOnList(reader, event, personId)) === 'listed') {
        return refuse(c, ENROL, { ...ALREADY_ON_LIST, target: personId });
      }
      const [dwelling] = await reader.registry.dwellings(reader.context, {
        personIds: [personId],
      });
      if (!dwelling || !event.villageCodes.includes(dwelling.villageCode)) {
        return refuse(c, ENROL, { ...OUTSIDE_AREA, target: personId });
      }
      await commitChange(c.env.DB, {
        ...enrollment(c, event.eventId, personId),
        audit: c.var.audit,
      });
      return c.json({ enrolled: true as const }, 201);
    },
  )
  .post(
    '/:eventId/found-people',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.enrolInEmergency, ENROL, ENROL_FIELDS),
    requireEnroller,
    checkedBody(registerInEmergencySchema, ENROL),
    zValidator('json', registerInEmergencySchema),
    async (c) => {
      const event = await openEventOf(c);
      if ('refusal' in event) return refuse(c, ENROL, event.refusal);
      const { eventId } = event;
      const { dwelling, registerAnyway, ...facts } = c.req.valid('json');
      const reader = readerOf(c);
      const result = await reader.registry.registerInEmergency(reader.context, {
        person: {
          ...facts,
          dwelling:
            'handle' in dwelling
              ? { dwellingId: (await c.var.handles.resolve('dwelling', dwelling.handle)) ?? null }
              : dwelling,
        },
        temporaryReason: { eventReference: eventId },
        withinVillages: event.villageCodes,
        seen:
          registerAnyway &&
          (await c.var.handles.resolve('possible-duplicates', registerAnyway.seen)),
        alongside: (personId) => enrollment(c, eventId, personId),
      });
      if (result.outcome === 'possible_duplicate') {
        const people = await foundPeopleView(reader, c.var.handles, result.personIds);
        // The registry recorded the refusal; that these Persons are shown is recorded here.
        await c.var.audit.record({
          ...SHOW_POSSIBLE_DUPLICATES,
          outcome: 'granted',
          targetReference: eventId,
          details: { list: 'possible-duplicates', filters: {}, resultCount: people.length },
        });
        c.header('Cache-Control', 'no-store');
        return c.json(
          errorBody('POSSIBLE_DUPLICATE', 'The Person may already be registered', {
            people,
            elsewhere: result.elsewhere,
            seen: await c.var.handles.issue('possible-duplicates', result.seen),
          } satisfies PossibleDuplicates),
          409,
        );
      }
      return c.json({ handle: await c.var.handles.issue('person', result.personId) }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEnrollmentRoutes = typeof enrollmentRoutes;
