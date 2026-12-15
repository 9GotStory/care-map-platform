import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { TRANSFER_REQUESTED } from '@shared/modules/registry';
import { transferRequestSchema } from '@shared/schemas/transfer';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { exists } from '../master-data/master-data-repository';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS } from '../permissions';
import { PERSON_NOT_FOUND, personOf, recordedBy, registryAction } from './person-operation';
import { hasResponsibilityToTransfer } from './transfer';
import { pendingTransferRequest, transferRequestStatement } from './transfer-repository';

const REQUEST = registryAction(TRANSFER_ACTIONS.request);

/** A Person who died or was Registered in Error has nothing left to transfer (Spec #4). */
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
  message: 'State the reason for this request',
  status: 422,
};

const SAME_UNIT: Refusal = {
  code: 'SAME_UNIT',
  message: 'The receiving unit is already the Primary Responsible Unit',
  status: 422,
};

const SERVICE_UNIT_NOT_FOUND: Refusal = {
  code: 'SERVICE_UNIT_NOT_FOUND',
  message: 'The Service Unit is not in master data',
  status: 422,
};

/**
 * Requesting a Transfer from the person page (#20; #1 story 96): it lands as pending
 * for the District Health Office to decide (#59), and changes no responsibility.
 */
export const transferRoutes = new Hono<AppEnv>().post(
  '/transfer-request',
  requirePermission(REGISTRY_PERMISSIONS, TRANSFER_ACTIONS.request, REQUEST, ['care']),
  checkedBody(transferRequestSchema, REQUEST),
  zValidator('json', transferRequestSchema),
  async (c) => {
    const person = await personOf(c);
    if ('refusal' in person) return refuse(c, REQUEST, person.refusal);
    const { personId, serviceUnitId: currentUnitId } = person.row;
    const refused = (refusal: Refusal) => refuse(c, REQUEST, { ...refusal, target: personId });
    const { receivingUnitId } = c.req.valid('json');
    const reason = c.req.valid('json').reason.trim();
    // Only unit staff hold this action, so their scope holds no Unassigned Person.
    if (currentUnitId === null) return refused(PERSON_NOT_FOUND);
    if (!hasResponsibilityToTransfer(person.row)) return refused(NOTHING_TO_TRANSFER);
    if (await pendingTransferRequest(c.env.DB, personId)) return refused(TRANSFER_PENDING);
    if (reason === '') return refused(REASON_REQUIRED);
    if (receivingUnitId === currentUnitId) return refused(SAME_UNIT);
    // Only a Service Unit in master data: the District Health Office is never one (ADR-0007).
    if (!(await exists(c.env.DB, 'service-unit', receivingUnitId))) {
      return refused(SERVICE_UNIT_NOT_FOUND);
    }
    // Their first, as nothing decides a request before #59: numbered so that only one is kept.
    const sequence = 1;
    await commitChange(c.env.DB, {
      changes: [
        transferRequestStatement(c.env.DB, {
          requestId: c.var.newId(),
          personId,
          sequence,
          currentUnitId,
          receivingUnitId,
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
      // Two requests at once both take the next number; the database keeps the first.
      refusals: [
        {
          matches: /UNIQUE constraint failed: registry_transfer_request\.person_id/,
          code: TRANSFER_PENDING.code,
          message: TRANSFER_PENDING.message,
        },
      ],
    });
    return c.json({ requested: true as const }, 201);
  },
);
