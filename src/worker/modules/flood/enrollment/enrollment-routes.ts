import { zValidator } from '@hono/zod-validator';
import { FLOOD_MODULE } from '@shared/modules/flood';
import { emergencyEnrollmentSchema } from '@shared/schemas/emergency-enrollment';
import { registerInEmergencySchema, type PossibleDuplicates } from '@shared/schemas/person';
import { Hono, type Context } from 'hono';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requireDecision } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import {
  commitChange,
  type ExpectedRefusal,
  type ModuleChange,
} from '../../../platform/transactions';
import { registryContractOf, type ListReader } from '../../registry/public-contract';
import {
  isInArea,
  LIST_FIELDS,
  nobodyToEvacuate,
  PERSON_NOT_FOUND,
  standingOnList,
} from '../event-list/event-list';
import { EVENT_NOT_FOUND, findFloodEvent, type ListedEventRow } from '../events/event-repository';
import { decideEmergencyEnrollment, FLOOD_ACTIONS } from '../permissions';
import { emergencyEnrollmentStatement } from './enrollment-repository';
import { foundPeopleView } from './found-people-view';

const ENROL = { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.enrolInEmergency };

/** Shown before anyone is registered, so it is recorded as what it is: a read, and no enrollment. */
const SHOW_POSSIBLE_DUPLICATES: AuditedAction = {
  moduleId: FLOOD_MODULE.moduleId,
  action: 'emergency-enrollment.view-possible-duplicates',
};

/** A closed event is read-only (Spec #2 story 88). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'Nobody is added to a closed Flood Event',
  status: 409,
} as const satisfies Refusal;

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

/** Neither is anyone to evacuate, so neither is ever on the list. */
const NOBODY_TO_EVACUATE = {
  deceased: {
    code: 'PERSON_DECEASED',
    message: 'A Deceased Person is not enrolled',
    status: 409,
    auditedAs: NOT_ENROLLABLE,
  },
  registered_in_error: {
    code: 'REGISTERED_IN_ERROR',
    message: 'A record Registered in Error is not enrolled',
    status: 409,
    auditedAs: NOT_ENROLLABLE,
  },
} as const satisfies Record<string, Refusal>;

/** The list holds only whoever lives in the area (Spec #2; Product Owner, 2026-12-17, #34). */
const OUTSIDE_AREA = {
  code: 'OUTSIDE_AREA',
  message: "Their Primary Residence is outside the event's area",
  status: 409,
} as const satisfies Refusal;

/** Nobody can say whether they live in the area: their Residence is recorded first. */
const NO_PRIMARY_RESIDENCE = {
  code: 'NO_PRIMARY_RESIDENCE',
  message: 'This Person has no Primary Residence on record',
  status: 409,
} as const satisfies Refusal;

/** What the database refuses an enrollment for, when something else was saved first. */
const ENROLLMENT_REFUSALS: ExpectedRefusal[] = [
  { matches: /UNIQUE constraint failed: flood_enrollment\./, ...ALREADY_ON_LIST },
  { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
];

const requireEnroller = requireDecision(
  (account) => decideEmergencyEnrollment(account, LIST_FIELDS),
  ENROL,
);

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
const enrollmentChange = (c: Context<AppEnv>, eventId: string, personId: string) =>
  ({
    changes: [
      emergencyEnrollmentStatement(c.env.DB, {
        enrollmentId: c.var.newId(),
        personId,
        eventId,
        startedAt: new Date(c.var.now()).toISOString(),
        startedBy: c.var.account.userId,
      }),
    ],
    entry: { ...ENROL, outcome: 'granted', targetReference: personId },
    refusals: ENROLLMENT_REFUSALS,
  }) satisfies ModuleChange;

/**
 * Emergency Enrollment in a Flood Event (Spec #2 stories 67–73; GLOSSARY): of a Person already
 * in the registry, or of one registered with it. Neither writes a Domain Event: the Spec names
 * none, and no other Module turns on it.
 */
export const enrollmentRoutes = new Hono<AppEnv>()
  // What the form starts from: no Person is in it, so only a refusal is recorded.
  .get('/:eventId/enrollment-form', requireEnroller, async (c) => {
    const event = await openEventOf(c);
    if ('refusal' in event) return refuse(c, ENROL, event.refusal);
    const { eventId, name, villageCodes } = event;
    // As the registry decides it: whoever is not kept to their own unit names the unit.
    const choosesUnit = c.var.authorization.organizationScope.kind === 'geographic-scope';
    return c.json({ event: { eventId, name }, villageCodes, choosesUnit });
  })
  .post(
    '/:eventId/emergency-enrollments',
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
      // Recorded under the ID that stands, when the one named was merged away (BEH-018).
      const personId = state.aliasOf ?? state.personId;
      const nobody = nobodyToEvacuate(state);
      if (nobody) return refuse(c, ENROL, { ...NOBODY_TO_EVACUATE[nobody], target: personId });
      if ((await standingOnList(reader, event, personId)) === 'listed') {
        return refuse(c, ENROL, { ...ALREADY_ON_LIST, target: personId });
      }
      const [dwelling] = await reader.registry.dwellings(reader.context, {
        personIds: [personId],
      });
      if (!dwelling) return refuse(c, ENROL, { ...NO_PRIMARY_RESIDENCE, target: personId });
      if (!isInArea(event, dwelling)) {
        return refuse(c, ENROL, { ...OUTSIDE_AREA, target: personId });
      }
      const guard = await reader.registry.newReferences(reader.context, { personIds: [personId] });
      const enrollment = enrollmentChange(c, event.eventId, personId);
      await commitChange(c.env.DB, {
        ...enrollment,
        changes: [...guard.changes, ...enrollment.changes],
        refusals: [...guard.refusals, ...enrollment.refusals],
        audit: c.var.audit,
      });
      return c.json({ enrolled: true as const }, 201);
    },
  )
  .post(
    '/:eventId/found-people',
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
        alongside: (personId) => enrollmentChange(c, eventId, personId),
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
