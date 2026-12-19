import { zValidator } from '@hono/zod-validator';
import { FLOOD_MODULE } from '@shared/modules/flood';
import {
  recordPriorityOverrideSchema,
  withdrawPriorityOverrideSchema,
  type PriorityLevel,
} from '@shared/schemas/evacuation-priority';
import { Hono, type Context } from 'hono';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { ChangeRefusedError, commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { LIST_FIELDS, PERSON_NOT_FOUND, standingOnList } from '../event-list/event-list';
import { EVENT_NOT_FOUND, findFloodEvent } from '../events/event-repository';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS } from '../permissions';
import { priorityCriteriaInForce, type PriorityCriteria } from './criteria';
import { overrideRecordsOf, overrideStatement, type OverrideRecord } from './override-repository';

const OVERRIDE = { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.overridePriority };
/** How a withdrawal is recorded in the Audit Log. It needs the same permission as an override. */
const WITHDRAWN_ACTION = 'priority-override.withdraw';

/** After closing, only a correction with a reason is added (Spec #2 stories 88 and 89, #37). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'A closed Flood Event takes no more overrides',
  status: 409,
} as const satisfies Refusal;

/** They moved, left or died since the list was read, or were never in this event. */
const PERSON_NOT_ON_LIST: Refusal = {
  code: 'PERSON_NOT_ON_LIST',
  message: "This Person is not on the event's list",
  status: 409,
};

/** Another override or withdrawal was saved for this Person at the same moment. */
const OVERRIDE_CHANGED = {
  code: 'OVERRIDE_CHANGED',
  message: 'The override of this Person changed meanwhile',
  status: 409,
} as const satisfies Refusal;

/** Nothing to withdraw: no override of this Person is in force in this event. */
const NO_OVERRIDE = {
  code: 'NO_OVERRIDE',
  message: 'No Priority Override of this Person is in force',
  status: 409,
} as const satisfies Refusal;

/** A level comes from a criteria version (Spec #2): with none in force there is none to give. */
const NO_PRIORITY_CRITERIA = {
  code: 'NO_PRIORITY_CRITERIA',
  message: 'No Evacuation Priority criteria are in force to give a level',
  status: 409,
} as const satisfies Refusal;

const LEVEL_NOT_IN_CRITERIA = {
  code: 'LEVEL_NOT_IN_CRITERIA',
  message: 'The criteria in force give no such level',
  status: 422,
} as const satisfies Refusal;

/** An override to make, or the one in force to withdraw, with the reason for it. */
type Change = { person: string; reason: string } & (
  { kind: 'override'; level: PriorityLevel } | { kind: 'withdrawal'; level: null }
);

/**
 * Adds an override or a withdrawal to a Person's history in this open event, with its audit
 * entry, together or not at all (BEH-048). Only for someone on the list as it stands.
 */
async function save(
  c: Context<AppEnv>,
  priorityCriteria: readonly PriorityCriteria[],
  { person, reason, kind, level }: Change,
) {
  const event = await findFloodEvent(c.env.DB, c.req.param('eventId') ?? '');
  if (!event) return refuse(c, OVERRIDE, EVENT_NOT_FOUND);
  const { eventId } = event;
  if (event.closedAt !== null) return refuse(c, OVERRIDE, { ...EVENT_CLOSED, target: eventId });
  if (level !== null) {
    const criteria = priorityCriteriaInForce(priorityCriteria, c.var.configuration);
    if (!criteria) return refuse(c, OVERRIDE, { ...NO_PRIORITY_CRITERIA, target: eventId });
    if (!criteria.levels.includes(level)) {
      return refuse(c, OVERRIDE, { ...LEVEL_NOT_IN_CRITERIA, target: eventId });
    }
  }
  const reader = { db: c.env.DB, registry: registryContractOf(c), context: c.var.authorization };
  const personId = await c.var.handles.resolve('person', person);
  if (!personId) return refuse(c, OVERRIDE, PERSON_NOT_FOUND);
  const [responsible] = await reader.registry.responsibleUnits(reader.context, {
    personIds: [personId],
  });
  if (!responsible) return refuse(c, OVERRIDE, { ...PERSON_NOT_FOUND, target: personId });
  const standing = await standingOnList(reader, event, personId);
  if (standing !== 'listed') {
    const refusal = standing === 'not_listed' ? PERSON_NOT_ON_LIST : PERSON_NOT_FOUND;
    return refuse(c, OVERRIDE, { ...refusal, target: personId });
  }
  const history = await overrideRecordsOf(c.env.DB, eventId, [personId]);
  if (kind === 'withdrawal' && history.at(-1)?.kind !== 'override') {
    return refuse(c, OVERRIDE, { ...NO_OVERRIDE, target: personId });
  }
  const record: OverrideRecord = {
    personId,
    version: history.length + 1,
    kind,
    level,
    reason,
    enteredAt: new Date(c.var.now()).toISOString(),
    enteredBy: c.var.account.userId,
    serviceUnitId: recordingUnit(c.var.account, responsible.responsibleUnit),
  };
  try {
    await commitChange(c.env.DB, {
      changes: [overrideStatement(c.env.DB, eventId, record)],
      audit: c.var.audit,
      entry: {
        ...OVERRIDE,
        // What was done, as its own action; never the level or the reason (BEH-050).
        ...(kind === 'withdrawal' ? { action: WITHDRAWN_ACTION } : {}),
        outcome: 'granted',
        targetReference: personId,
      },
      refusals: [
        { matches: /UNIQUE constraint failed: flood_priority_override\./, ...OVERRIDE_CHANGED },
        { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
      ],
    });
  } catch (error) {
    if (!(error instanceof ChangeRefusedError)) throw error;
    // Already recorded as refused.
    return c.json(errorBody(error.code, error.message), error.status);
  }
  return c.json({ saved: kind }, 201);
}

const MAY_OVERRIDE = requirePermission(
  FLOOD_PERMISSIONS,
  FLOOD_ACTIONS.overridePriority,
  OVERRIDE,
  LIST_FIELDS,
);

/**
 * Overriding a Person's Evacuation Priority within one Flood Event, and withdrawing it (Spec #2
 * stories 56–59). Each applies only within its event; the calculated value is never touched.
 */
export const priorityOverrideRoutes = (priorityCriteria: readonly PriorityCriteria[]) =>
  new Hono<AppEnv>()
    .post(
      '/:eventId/priority-override',
      MAY_OVERRIDE,
      checkedBody(recordPriorityOverrideSchema, OVERRIDE),
      zValidator('json', recordPriorityOverrideSchema),
      (c) => save(c, priorityCriteria, { ...c.req.valid('json'), kind: 'override' }),
    )
    .post(
      '/:eventId/priority-override/withdrawal',
      MAY_OVERRIDE,
      checkedBody(withdrawPriorityOverrideSchema, OVERRIDE),
      zValidator('json', withdrawPriorityOverrideSchema),
      (c) => save(c, priorityCriteria, { ...c.req.valid('json'), kind: 'withdrawal', level: null }),
    );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type PriorityOverrideRoutes = ReturnType<typeof priorityOverrideRoutes>;
