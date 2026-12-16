import { zValidator } from '@hono/zod-validator';
import { EVACUATION_STATUS_RECORDED, FLOOD_MODULE } from '@shared/modules/flood';
import {
  recordEvacuationStatusSchema,
  type RecordEvacuationStatus,
  type StatusChangedDetails,
} from '@shared/schemas/evacuation-status';
import { Hono } from 'hono';
import type { SignedInAccount } from '../../../platform/accounts/account-repository';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { ChangeRefusedError, commitChange } from '../../../platform/transactions';
import { registryContractOf, type PrimaryResponsibleUnit } from '../../registry/public-contract';
import { standingOnList } from '../event-list/event-list';
import { EVENT_NOT_FOUND, findFloodEvent } from '../events/event-repository';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS } from '../permissions';
import { toTheMinute } from '../to-the-minute';
import { currentOf, isRepeat, type StatusRecord } from './evacuation-status';
import { listEvacuationLocations, statusRecordsOf, statusStatement } from './status-repository';
import { statusesFrom, statusesOf } from './status-view';

const RECORD_STATUS = { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.recordStatus };

/** What it takes to say that a Person is on the event's list, and whose they are. */
const RECORD_FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/** After closing, only a correction with a reason is added (Spec #2 stories 88 and 89, #37). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'A closed Flood Event takes no more statuses',
  status: 409,
} as const satisfies Refusal;

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND: Refusal = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
};

/** They moved, left or died since the list was read, or were never in this event. */
const PERSON_NOT_ON_LIST: Refusal = {
  code: 'PERSON_NOT_ON_LIST',
  message: "This Person is not on the event's list",
  status: 409,
};

const EFFECTIVE_IN_FUTURE: Refusal = {
  code: 'EFFECTIVE_IN_FUTURE',
  message: 'A status took effect now or earlier',
  status: 422,
};

const EFFECTIVE_BEFORE_START: Refusal = {
  code: 'EFFECTIVE_BEFORE_START',
  message: 'A status took effect after the Flood Event began',
  status: 422,
};

const LOCATION_NOT_FOUND: Refusal = {
  code: 'EVACUATION_LOCATION_NOT_FOUND',
  message: 'No such Evacuation Location',
  status: 422,
};

/** The Person has been recorded since whoever saves last looked; answered with how they stand now. */
const STATUS_CHANGED = {
  code: 'STATUS_CHANGED',
  message: 'A newer status was recorded for this Person',
  status: 409,
} as const satisfies Refusal;

/** An update's status and details, as a record holds them. */
function statusAndDetails(
  update: RecordEvacuationStatus,
): Pick<
  StatusRecord,
  'status' | 'evacuationLocationId' | 'elsewhereNote' | 'stayingReason' | 'unreachableNote'
> {
  const destination = update.status === 'evacuated' ? update.destination : undefined;
  return {
    status: update.status,
    evacuationLocationId: destination?.kind === 'location' ? destination.locationId : null,
    elsewhereNote: destination?.kind === 'elsewhere' ? destination.note : null,
    stayingReason: update.status === 'staying_in_place' ? update.reason : null,
    unreachableNote: (update.status === 'unreachable' && update.note) || null,
  };
}

/** The unit an account records for: its own when it answers for the Person, else the District Health Office. */
function recordingUnit(
  { roles }: Pick<SignedInAccount, 'roles'>,
  unit: PrimaryResponsibleUnit,
): string | null {
  if (unit.kind !== 'unit') return null;
  return roles.some((role) => 'serviceUnitId' in role && role.serviceUnitId === unit.serviceUnitId)
    ? unit.serviceUnitId
    : null;
}

/** Recording a Person's Evacuation Status within a Flood Event (Spec #2 stories 39–52). */
export const evacuationStatusRoutes = new Hono<AppEnv>().post(
  '/:eventId/evacuation-status',
  requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.recordStatus, RECORD_STATUS, RECORD_FIELDS),
  checkedBody(recordEvacuationStatusSchema, RECORD_STATUS),
  zValidator('json', recordEvacuationStatusSchema),
  async (c) => {
    const update = c.req.valid('json');
    const { person, seenVersion } = update;
    const event = await findFloodEvent(c.env.DB, c.req.param('eventId'));
    if (!event) return refuse(c, RECORD_STATUS, EVENT_NOT_FOUND);
    const { eventId } = event;
    if (event.closedAt !== null) {
      return refuse(c, RECORD_STATUS, { ...EVENT_CLOSED, target: eventId });
    }
    const reader = { db: c.env.DB, registry: registryContractOf(c), context: c.var.authorization };
    const personId = await c.var.handles.resolve('person', person);
    if (!personId) return refuse(c, RECORD_STATUS, PERSON_NOT_FOUND);
    // Read first: whoever is out of reach has no row here, and is never taken for Unassigned.
    const [responsible] = await reader.registry.responsibleUnits(reader.context, {
      personIds: [personId],
    });
    if (!responsible) return refuse(c, RECORD_STATUS, { ...PERSON_NOT_FOUND, target: personId });
    const standing = await standingOnList(reader, event, personId);
    if (standing !== 'listed') {
      const refusal = standing === 'not_listed' ? PERSON_NOT_ON_LIST : PERSON_NOT_FOUND;
      return refuse(c, RECORD_STATUS, { ...refusal, target: personId });
    }
    const recorded = statusAndDetails(update);
    const { evacuationLocationId } = recorded;
    if (
      evacuationLocationId !== null &&
      !(await listEvacuationLocations(c.env.DB)).some(
        ({ locationId }) => locationId === evacuationLocationId,
      )
    ) {
      return refuse(c, RECORD_STATUS, { ...LOCATION_NOT_FOUND, target: personId });
    }
    const now = c.var.now();
    const stated = update.effectiveAt === undefined ? now : Date.parse(update.effectiveAt);
    const effectiveAt = toTheMinute(stated);
    if (stated > now) {
      return refuse(c, RECORD_STATUS, { ...EFFECTIVE_IN_FUTURE, target: personId });
    }
    if (effectiveAt < Date.parse(event.startedAt)) {
      return refuse(c, RECORD_STATUS, { ...EFFECTIVE_BEFORE_START, target: personId });
    }
    const record: StatusRecord = {
      personId,
      version: seenVersion + 1,
      ...recorded,
      effectiveAt: new Date(effectiveAt).toISOString(),
      enteredAt: new Date(now).toISOString(),
      enteredBy: c.var.account.userId,
      serviceUnitId: recordingUnit(c.var.account, responsible.responsibleUnit),
    };
    const currentStatus = async (): Promise<StatusChangedDetails> => ({
      current: (await statusesOf(reader, eventId, [personId]))(personId),
    });
    const history = await statusRecordsOf(c.env.DB, eventId, [personId]);
    // A late entry for an earlier time joins the history, and whoever entered it is told so.
    const outcomeOf = async (records: readonly StatusRecord[], own: StatusRecord) => ({
      becameCurrent: currentOf(records) === own,
      current: (await statusesFrom(reader, records))(personId),
    });
    const made = history.find(({ version }) => version === record.version);
    if (made && isRepeat(record, made, { timeStated: update.effectiveAt !== undefined })) {
      await c.var.audit.record({
        ...RECORD_STATUS,
        outcome: 'granted',
        reason: 'ALREADY_RECORDED',
        targetReference: personId,
      });
      return c.json(await outcomeOf(history, made), 201);
    }
    if (history.length !== seenVersion) {
      const details = await currentStatus();
      return refuse(c, RECORD_STATUS, { ...STATUS_CHANGED, target: personId, details });
    }
    // Worked out before the save, so that nothing after it can fail and deny it.
    const outcome = await outcomeOf([...history, record], record);
    try {
      await commitChange(c.env.DB, {
        changes: [statusStatement(c.env.DB, eventId, record)],
        events: [
          c.var.outbox.event({
            ...EVACUATION_STATUS_RECORDED,
            aggregateId: `${eventId}:${personId}`,
            aggregateVersion: record.version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...RECORD_STATUS, outcome: 'granted', targetReference: personId },
        refusals: [
          // Two updates on the same version: the second finds the first already written.
          { matches: /UNIQUE constraint failed: flood_evacuation_status\./, ...STATUS_CHANGED },
          { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
        ],
      });
    } catch (error) {
      if (!(error instanceof ChangeRefusedError)) throw error;
      // Already recorded as refused.
      const details = error.code === STATUS_CHANGED.code ? await currentStatus() : undefined;
      return c.json(errorBody(error.code, error.message, details), error.status);
    }
    return c.json(outcome, 201);
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type EvacuationStatusRoutes = typeof evacuationStatusRoutes;
