import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { CARE_RESPONSIBILITY_CHANGED, TRANSFER_REQUESTED } from '@shared/modules/registry';
import {
  directTransferSchema,
  transferRequestSchema,
  type TransferRequest,
} from '@shared/schemas/transfer';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { exists, SERVICE_UNIT_NOT_FOUND } from '../master-data/master-data-repository';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS, TRANSFER_DECISION_ACTIONS } from '../permissions';
import { assignmentStatement } from '../work-queues/unassigned-repository';
import {
  activePersonOf,
  DECEASED_MEANWHILE,
  DISPOSITION_STARTED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  PERSON_NOT_ACTIVE,
  PERSON_NOT_FOUND,
  personOf,
  recordedBy,
  registryAction,
} from './person-operation';
import { hasResponsibilityToTransfer, UNIT_CHANGED_MEANWHILE } from './transfer';
import {
  pendingTransferRequest,
  transferRequestCount,
  transferRequestStatement,
} from './transfer-repository';

const REQUEST = registryAction(TRANSFER_ACTIONS.request);
const PERFORM = registryAction(TRANSFER_DECISION_ACTIONS.perform);

/** A Person who died or was Registered in Error has nothing left to transfer (Spec #4), nor has one Unassigned. */
const NOTHING_TO_TRANSFER: Refusal = {
  code: 'NOTHING_TO_TRANSFER',
  message: 'This Person has no responsibility left to transfer',
  status: 409,
};

/** At most one pending request per Person (GLOSSARY). */
const TRANSFER_PENDING = {
  code: 'TRANSFER_PENDING',
  message: 'A Transfer request for this Person is already pending',
  status: 409,
} as const satisfies Refusal;

const REASON_REQUIRED: Refusal = {
  code: 'REASON_REQUIRED',
  message: 'State the reason for this Transfer',
  status: 422,
};

const SAME_UNIT: Refusal = {
  code: 'SAME_UNIT',
  message: 'The receiving unit is already the Primary Responsible Unit',
  status: 422,
};

/** A request was made while this one, or a direct Transfer, was being saved. */
const PENDING_MEANWHILE: ExpectedRefusal = {
  matches:
    /a transfer request of this person is pending|UNIQUE constraint failed: registry_transfer_request\.person_id/,
  code: TRANSFER_PENDING.code,
  message: TRANSFER_PENDING.message,
};

/** Why this cannot be the receiving unit and the reason of a Transfer from the current unit, if so. */
async function refusalOf(
  db: D1Database,
  currentUnitId: string,
  { receivingUnitId, reason }: TransferRequest,
): Promise<Refusal | null> {
  if (reason.trim() === '') return REASON_REQUIRED;
  if (receivingUnitId === currentUnitId) return SAME_UNIT;
  // Only a Service Unit in master data: the District Health Office is never one (ADR-0007).
  return (await exists(db, 'service-unit', receivingUnitId)) ? null : SERVICE_UNIT_NOT_FOUND;
}

/**
 * Transfers from the person page. A unit requests one (#20; #1 story 96): it lands as pending for
 * the District Health Office to decide (#59), and changes no responsibility. The office performs
 * one directly (#59; Spec #4 story 115), which changes it at once.
 */
export const transferRoutes = new Hono<AppEnv>()
  .post(
    '/transfer-request',
    requirePermission(REGISTRY_PERMISSIONS, TRANSFER_ACTIONS.request, REQUEST, ['care']),
    checkedBody(transferRequestSchema, REQUEST),
    zValidator('json', transferRequestSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, REQUEST, person.refusal);
      const { personId, serviceUnitId: currentUnitId } = person.row;
      const refused = (refusal: Refusal) => refuse(c, REQUEST, { ...refusal, target: personId });
      // Only unit staff hold this action, so their scope holds no Unassigned Person.
      if (currentUnitId === null) return refused(PERSON_NOT_FOUND);
      if (!hasResponsibilityToTransfer(person.row)) return refused(NOTHING_TO_TRANSFER);
      // No unit begins to be responsible for someone who is not Active (#22), so none is asked for.
      if (person.row.registrationStatus !== 'active') return refused(PERSON_NOT_ACTIVE);
      if (await pendingTransferRequest(c.env.DB, personId)) return refused(TRANSFER_PENDING);
      const stated = c.req.valid('json');
      const refusal = await refusalOf(c.env.DB, currentUnitId, stated);
      if (refusal) return refused(refusal);
      const reason = stated.reason.trim();
      const sequence = (await transferRequestCount(c.env.DB, personId)) + 1;
      await commitChange(c.env.DB, {
        changes: [
          transferRequestStatement(c.env.DB, {
            requestId: c.var.newId(),
            personId,
            sequence,
            currentUnitId,
            receivingUnitId: stated.receivingUnitId,
            requestingUnitId: currentUnitId,
            reason,
            ...recordedBy(c),
          }),
        ],
        events: [
          c.var.outbox.event({
            ...TRANSFER_REQUESTED,
            aggregateId: personId,
            aggregateVersion: sequence,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        // Traced with its reason (Spec #4 story 120); never the units before or after.
        entry: { ...REQUEST, outcome: 'granted', targetReference: personId, reason },
        refusals: [
          PENDING_MEANWHILE,
          UNIT_CHANGED_MEANWHILE,
          DECEASED_MEANWHILE,
          NOT_ACTIVE_MEANWHILE,
          DISPOSITION_STARTED_MEANWHILE,
        ],
      });
      return c.json({ requested: true as const }, 201);
    },
  )
  .post(
    '/transfer',
    requirePermission(REGISTRY_PERMISSIONS, TRANSFER_DECISION_ACTIONS.perform, PERFORM, ['care']),
    checkedBody(directTransferSchema, PERFORM),
    zValidator('json', directTransferSchema),
    async (c) => {
      const person = await activePersonOf(c);
      if ('refusal' in person) return refuse(c, PERFORM, person.refusal);
      const { personId, serviceUnitId: currentUnitId } = person.row;
      const refused = (refusal: Refusal) => refuse(c, PERFORM, { ...refusal, target: personId });
      if (currentUnitId === null) return refused(NOTHING_TO_TRANSFER);
      if (await pendingTransferRequest(c.env.DB, personId)) return refused(TRANSFER_PENDING);
      const stated = c.req.valid('json');
      const refusal = await refusalOf(c.env.DB, currentUnitId, stated);
      if (refusal) return refused(refusal);
      const reason = stated.reason.trim();
      const recorded = recordedBy(c);
      const version = person.row.careVersion + 1;
      await commitChange(c.env.DB, {
        changes: [
          assignmentStatement(c.env.DB, {
            personId,
            version,
            serviceUnitId: stated.receivingUnitId,
            reason,
            effectiveFrom: recorded.recordedAt,
            source: 'transfer',
            at: recorded.recordedAt,
            by: recorded.recordedBy,
          }),
        ],
        events: [
          c.var.outbox.event({
            ...CARE_RESPONSIBILITY_CHANGED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...PERFORM, outcome: 'granted', targetReference: personId, reason },
        refusals: [
          PENDING_MEANWHILE,
          UNIT_CHANGED_MEANWHILE,
          DECEASED_MEANWHILE,
          NOT_ACTIVE_MEANWHILE,
          DISPOSITION_STARTED_MEANWHILE,
        ],
      });
      return c.json({ transferred: true as const });
    },
  );
