import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import type { RegistrationStatus } from '@shared/schemas/person';
import {
  registeredInErrorSchema,
  type RegisteredInError,
} from '@shared/schemas/registration-status';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { requirePermissionSet } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { todayInThailand } from '../../../platform/thai-calendar';
import { commitChange } from '../../../platform/transactions';
import { REGISTERED_IN_ERROR_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { seenToken } from '../seen-token';
import { factsInEffect, factsSeen } from './facts-in-effect';
import { factsView } from './facts-view';
import {
  DISPOSITION_STARTED_MEANWHILE,
  personOf,
  REGISTERED_IN_ERROR,
  registryAction,
  STATUS_FORBIDS,
} from './person-operation';
import type { PersonRow } from './person-repository';
import { statusChangeOf } from './registration-status-change';
import {
  conditionsSeen,
  conditionsUnchangedStatement,
  REGISTRATION_STATUS_CHANGED_MEANWHILE,
  registrationStatusVersions,
  type StatusOperation,
} from './registration-status-repository';
import {
  cancelledTransfersSeen,
  cancelledTransfersView,
  cancelTransfers,
  PENDING_TRANSFERS_CHANGED,
} from './transfer-cancellation';
import { pendingTransferRequests, type TransferRequestRow } from './transfer-repository';

/** The actions this leaves in the Audit Log. */
const ACTION = {
  preview: registryAction(REGISTERED_IN_ERROR_ACTIONS.preview),
  mark: registryAction(REGISTERED_IN_ERROR_ACTIONS.mark),
  previewReversal: registryAction(REGISTERED_IN_ERROR_ACTIONS.previewReversal),
  reverse: registryAction(REGISTERED_IN_ERROR_ACTIONS.reverse),
} satisfies Record<string, AuditedAction>;

/** The consequences name where the Person lives, whose care they are in and their groups. */
const CONSEQUENCE_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/** The role's action and the Registry Steward permission set, both (#1 story 22). */
const requireSteward = (action: AuditedAction) =>
  requirePermissionSet('registry_steward', action, 'The Registry Steward permission is required');

const NOT_REGISTERED_IN_ERROR: Refusal = {
  code: 'NOT_REGISTERED_IN_ERROR',
  message: 'The record is not Registered in Error',
  status: 409,
  auditedAs: STATUS_FORBIDS,
};

const CONSEQUENCES_CHANGED: Refusal = {
  code: 'CONSEQUENCES_CHANGED',
  message: 'What this would do has changed; read it again',
  status: 409,
};

/** One of the two changes as it would be made now: the Person, the status it gives and its effects. */
interface Planned {
  row: PersonRow;
  to: RegistrationStatus;
  consequences: {
    from: RegistrationStatus;
    to: RegistrationStatus;
    /** What the registry keeps on the record as it is. */
    kept: ReturnType<typeof factsView>;
    /** The receiving units of the pending Transfer requests it cancels; none for a reversal. */
    cancelsTransfers: ReturnType<typeof cancelledTransfersView>;
  };
  pending: readonly TransferRequestRow[];
  /** The consequences as an opaque token, and what they were worked out from. */
  seen: string;
  conditions: string;
}

/** Works out a change for the Person of the request, or why it cannot be made now. */
type Plan = (c: Context<AppEnv>) => Promise<Planned | { refusal: Refusal }>;

async function planned(
  c: Context<AppEnv>,
  row: PersonRow,
  version: number,
  to: RegistrationStatus,
): Promise<Planned> {
  const conditions = await conditionsSeen(c.env.DB, row.personId);
  const facts = await factsInEffect(c.env.DB, row.personId);
  const pending =
    to === 'registered_in_error' ? await pendingTransferRequests(c.env.DB, row.personId) : [];
  return {
    row,
    to,
    pending,
    consequences: {
      from: row.registrationStatus,
      to,
      kept: factsView(facts),
      cancelsTransfers: cancelledTransfersView(pending),
    },
    seen: await seenToken([
      `status ${version}`,
      await factsSeen(facts),
      ...cancelledTransfersSeen(pending),
    ]),
    conditions,
  };
}

const planMark: Plan = async (c) => {
  const person = await personOf(c);
  if ('refusal' in person) return person;
  const { row } = person;
  const current = (await registrationStatusVersions(c.env.DB, row.personId)).at(-1);
  if (current?.status === 'registered_in_error') {
    return { refusal: { ...REGISTERED_IN_ERROR, target: row.personId } };
  }
  return planned(c, row, current?.version ?? 0, 'registered_in_error');
};

/** The reversal gives back the status the record held before it was marked (ADR-0008). */
const planReversal: Plan = async (c) => {
  const person = await personOf(c);
  if ('refusal' in person) return person;
  const { row } = person;
  const versions = await registrationStatusVersions(c.env.DB, row.personId);
  const before = versions.findLast(({ status }) => status !== 'registered_in_error');
  if (versions.at(-1)?.status !== 'registered_in_error' || !before) {
    return { refusal: { ...NOT_REGISTERED_IN_ERROR, target: row.personId } };
  }
  return planned(c, row, versions.length, before.status);
};

/** Answers what the change would do, recorded as the protected read it is (ADR-0029). */
async function showConsequences(c: Context<AppEnv>, audited: AuditedAction, plan: Plan) {
  const change = await plan(c);
  if ('refusal' in change) return refuse(c, audited, change.refusal);
  await c.var.audit.record({
    ...audited,
    outcome: 'granted',
    targetReference: change.row.personId,
  });
  c.header('Cache-Control', 'no-store');
  return c.json({ consequences: change.consequences, seen: change.seen });
}

/** Makes the change as it was shown, or refuses it when it would now do something else. */
async function makeChange(
  c: Context<AppEnv>,
  audited: AuditedAction,
  plan: Plan,
  operation: StatusOperation,
  { reason, seen }: RegisteredInError,
) {
  const made = await plan(c);
  if ('refusal' in made) return refuse(c, audited, made.refusal);
  const { personId } = made.row;
  if (seen !== made.seen) {
    return refuse(c, audited, { ...CONSEQUENCES_CHANGED, target: personId });
  }
  const change = await statusChangeOf(c, personId, {
    from: made.row.registrationStatus,
    status: made.to,
    operation,
    effectiveDate: todayInThailand(c.var.now()),
    reason,
  });
  if ('refusal' in change) return refuse(c, audited, change.refusal);
  // A reversal finds nothing to cancel, and gives back nothing that was.
  const cancelled =
    made.to === 'registered_in_error'
      ? cancelTransfers(c, personId, made.pending, 'registered_in_error')
      : { changes: [], events: [], entries: [] };
  await commitChange(c.env.DB, {
    changes: [
      conditionsUnchangedStatement(c.env.DB, personId, made.conditions),
      ...cancelled.changes,
      change.statement,
    ],
    events: [...cancelled.events, change.event],
    audit: c.var.audit,
    entry: { ...audited, outcome: 'granted', targetReference: personId, reason: change.reason },
    alsoEntries: cancelled.entries,
    refusals: [
      PENDING_TRANSFERS_CHANGED,
      REGISTRATION_STATUS_CHANGED_MEANWHILE,
      DISPOSITION_STARTED_MEANWHILE,
    ],
  });
  return c.json({ registrationStatus: made.to }, 201);
}

/**
 * Marking a record that should never have existed Registered in Error, and reversing that when it
 * was a mistake (#22; #1 story 117; ADR-0008), by a Registry Steward once they saw what it does.
 * It takes the record off every list and count, and each Module ends its enrollments on the Domain
 * Event; a reversal reopens none. Nothing the registry holds on it is deleted, ended or begun.
 */
export const registeredInErrorRoutes = new Hono<AppEnv>()
  .get(
    '/consequences',
    requirePermission(
      REGISTRY_PERMISSIONS,
      REGISTERED_IN_ERROR_ACTIONS.preview,
      ACTION.preview,
      CONSEQUENCE_FIELDS,
    ),
    requireSteward(ACTION.preview),
    (c) => showConsequences(c, ACTION.preview, planMark),
  )
  .post(
    '/',
    requirePermission(
      REGISTRY_PERMISSIONS,
      REGISTERED_IN_ERROR_ACTIONS.mark,
      ACTION.mark,
      CONSEQUENCE_FIELDS,
    ),
    requireSteward(ACTION.mark),
    checkedBody(registeredInErrorSchema, ACTION.mark),
    zValidator('json', registeredInErrorSchema),
    (c) => makeChange(c, ACTION.mark, planMark, 'registered_in_error', c.req.valid('json')),
  )
  .get(
    '/reversal/consequences',
    requirePermission(
      REGISTRY_PERMISSIONS,
      REGISTERED_IN_ERROR_ACTIONS.previewReversal,
      ACTION.previewReversal,
      CONSEQUENCE_FIELDS,
    ),
    requireSteward(ACTION.previewReversal),
    (c) => showConsequences(c, ACTION.previewReversal, planReversal),
  )
  .post(
    '/reversal',
    requirePermission(
      REGISTRY_PERMISSIONS,
      REGISTERED_IN_ERROR_ACTIONS.reverse,
      ACTION.reverse,
      CONSEQUENCE_FIELDS,
    ),
    requireSteward(ACTION.reverse),
    checkedBody(registeredInErrorSchema, ACTION.reverse),
    zValidator('json', registeredInErrorSchema),
    (c) => makeChange(c, ACTION.reverse, planReversal, 'error_reversal', c.req.valid('json')),
  );
