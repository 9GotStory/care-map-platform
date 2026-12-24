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
import { LIST_FIELDS } from '../event-list/event-list';
import { personOnOpenList } from '../event-list/person-on-list';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS, WITHDRAW_OVERRIDE_AUDIT_ACTION } from '../permissions';
import { recordedIdsOf } from '../recorded-ids';
import { priorityCriteriaInForce, type PriorityCriteria } from './criteria';
import { overrideRecordsOf, overrideStatement, type OverrideRecord } from './override-repository';

/** How each is recorded in the Audit Log, refused or granted: an override, and its withdrawal. */
const AUDITED = {
  override: { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.overridePriority },
  withdrawal: { moduleId: FLOOD_MODULE.moduleId, action: WITHDRAW_OVERRIDE_AUDIT_ACTION },
} as const;

/** After closing, only a correction with a reason is added (Spec #2 stories 88 and 89, #37). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'A closed Flood Event takes no more overrides',
  status: 409,
} as const satisfies Refusal;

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
type Change = { eventId: string; person: string; reason: string } & (
  { kind: 'override'; level: PriorityLevel } | { kind: 'withdrawal'; level: null }
);

/**
 * Adds an override or a withdrawal to a Person's history in this open event, with its audit
 * entry, together or not at all (BEH-048). Only for someone on the list as it stands.
 */
async function save(
  c: Context<AppEnv>,
  priorityCriteria: readonly PriorityCriteria[],
  change: Change,
) {
  const { eventId, person, reason } = change;
  const audited = AUDITED[change.kind];
  if (change.kind === 'override') {
    const criteria = priorityCriteriaInForce(priorityCriteria, c.var.configuration);
    if (!criteria) return refuse(c, audited, { ...NO_PRIORITY_CRITERIA, target: eventId });
    if (!criteria.levels.includes(change.level)) {
      return refuse(c, audited, { ...LEVEL_NOT_IN_CRITERIA, target: eventId });
    }
  }
  const found = await personOnOpenList(c, audited, { eventId, person, closed: EVENT_CLOSED });
  if (found instanceof Response) return found;
  const { personId, responsibleUnit, reader } = found;
  const history = await overrideRecordsOf(
    c.env.DB,
    eventId,
    await recordedIdsOf(reader, [personId]),
  );
  if (change.kind === 'withdrawal' && history.at(-1)?.kind !== 'override') {
    return refuse(c, audited, { ...NO_OVERRIDE, target: personId });
  }
  const record: OverrideRecord = {
    personId,
    version: history.length + 1,
    ...(change.kind === 'override'
      ? { kind: change.kind, level: change.level }
      : { kind: change.kind, level: null }),
    reason,
    enteredAt: new Date(c.var.now()).toISOString(),
    enteredBy: c.var.account.userId,
    serviceUnitId: recordingUnit(c.var.account, responsibleUnit),
  };
  const guard = await reader.registry.newReferences(reader.context, { personIds: [personId] });
  try {
    await commitChange(c.env.DB, {
      changes: [...guard.changes, overrideStatement(c.env.DB, eventId, record)],
      audit: c.var.audit,
      // References only: never the level or the reason (BEH-050).
      entry: { ...audited, outcome: 'granted', targetReference: personId },
      refusals: [
        ...guard.refusals,
        { matches: /UNIQUE constraint failed: flood_priority_override\./, ...OVERRIDE_CHANGED },
        { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
      ],
    });
  } catch (error) {
    if (!(error instanceof ChangeRefusedError)) throw error;
    // Already recorded as refused.
    return c.json(errorBody(error.code, error.message), error.status);
  }
  return c.json({ saved: change.kind }, 201);
}

/** Both need the one permission (story 59); each is audited as what it is. */
const mayChange = (kind: Change['kind']) =>
  requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.overridePriority, AUDITED[kind], LIST_FIELDS);

/**
 * Overriding a Person's Evacuation Priority within one Flood Event, and withdrawing it (Spec #2
 * stories 56–59). Each applies only within its event; the calculated value is never touched.
 */
export const priorityOverrideRoutes = (priorityCriteria: readonly PriorityCriteria[]) =>
  new Hono<AppEnv>()
    .post(
      '/:eventId/priority-override',
      mayChange('override'),
      checkedBody(recordPriorityOverrideSchema, AUDITED.override),
      zValidator('json', recordPriorityOverrideSchema),
      (c) =>
        save(c, priorityCriteria, {
          ...c.req.valid('json'),
          eventId: c.req.param('eventId'),
          kind: 'override',
        }),
    )
    .post(
      '/:eventId/priority-override/withdrawal',
      mayChange('withdrawal'),
      checkedBody(withdrawPriorityOverrideSchema, AUDITED.withdrawal),
      zValidator('json', withdrawPriorityOverrideSchema),
      (c) =>
        save(c, priorityCriteria, {
          ...c.req.valid('json'),
          eventId: c.req.param('eventId'),
          kind: 'withdrawal',
          level: null,
        }),
    );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type PriorityOverrideRoutes = ReturnType<typeof priorityOverrideRoutes>;
