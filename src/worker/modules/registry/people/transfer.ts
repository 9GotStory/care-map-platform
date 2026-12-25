import type { Context } from 'hono';
import { CARE_RESPONSIBILITY_CHANGED, TRANSFER_REQUEST_RESOLVED } from '@shared/modules/registry';
import type { TransferOutcome } from '@shared/schemas/work-queues';
import { authorize, type OrganizationScope } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS, TRANSFER_DECISION_ACTIONS } from '../permissions';
import { assignmentStatement } from '../work-queues/unassigned-repository';
import {
  DECEASED_MEANWHILE,
  DISPOSITION_STARTED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
} from './person-operation';
import type { PersonRow, RecordedRow } from './person-repository';

/** The unit a Transfer would take the Person from is no longer the one responsible for them. */
export const UNIT_CHANGED = {
  code: 'RESPONSIBLE_UNIT_CHANGED',
  message: 'Another unit became the Primary Responsible Unit',
} as const;

/** It changed while a Transfer was being requested, approved or performed. */
const UNIT_CHANGED_MEANWHILE: ExpectedRefusal = {
  matches:
    /a transfer is requested from the unit responsible|UNIQUE constraint failed: registry_care_responsibility_version\./,
  ...UNIT_CHANGED,
};

/** At most one pending request per Person (GLOSSARY). */
export const TRANSFER_PENDING = {
  code: 'TRANSFER_PENDING',
  message: 'A Transfer request for this Person is already pending',
  status: 409,
} as const satisfies Refusal;

/** A request waits by now, or another does since a merge: no Transfer passes it by. */
const PENDING_MEANWHILE: ExpectedRefusal = {
  matches:
    /a transfer request of this person is pending|UNIQUE constraint failed: registry_transfer_request\.person_id/,
  code: TRANSFER_PENDING.code,
  message: TRANSFER_PENDING.message,
};

/** What may stop a Transfer, asked for or made, while it is being saved. */
export const TRANSFER_MEANWHILE: ExpectedRefusal[] = [
  PENDING_MEANWHILE,
  UNIT_CHANGED_MEANWHILE,
  DECEASED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  DISPOSITION_STARTED_MEANWHILE,
];

/** Makes the receiving unit the Primary Responsible Unit from now on, and announces it. */
export function transferTo(
  c: Context<AppEnv>,
  { personId, careVersion }: Pick<PersonRow, 'personId' | 'careVersion'>,
  { receivingUnitId, reason }: { receivingUnitId: string; reason: string },
  { recordedAt, recordedBy }: RecordedRow,
): { change: D1PreparedStatement; event: D1PreparedStatement } {
  const version = careVersion + 1;
  return {
    change: assignmentStatement(c.env.DB, {
      personId,
      version,
      serviceUnitId: receivingUnitId,
      reason,
      effectiveFrom: recordedAt,
      source: 'transfer',
      at: recordedAt,
      by: recordedBy,
    }),
    event: c.var.outbox.event({
      ...CARE_RESPONSIBILITY_CHANGED,
      aggregateId: personId,
      aggregateVersion: version,
      payload: {},
    }),
  };
}

/** Whether a Person has a responsibility left to transfer: not once Deceased or Registered in Error (Spec #4). */
export const hasResponsibilityToTransfer = (
  row: Pick<PersonRow, 'serviceUnitId' | 'vitalStatus' | 'registrationStatus'>,
): boolean =>
  row.serviceUnitId !== null &&
  row.vitalStatus !== 'deceased' &&
  row.registrationStatus !== 'registered_in_error';

/** Whether the caller is of this unit itself: reaching its people some other way does not count. */
export const isOfUnits = (scope: OrganizationScope, unitId: string | null): boolean =>
  scope.kind === 'service-units' && scope.serviceUnitIds.some((own) => own === unitId);

/** Whether a Transfer can begin now: the Person is Active, has a unit, and nothing is pending. */
const transferable = (row: PersonRow, pending: boolean): boolean =>
  hasResponsibilityToTransfer(row) && row.registrationStatus === 'active' && !pending;

/**
 * Whether the person page offers this reader to request a Transfer: staff of the
 * Primary Responsible Unit, while the Person is Active and nothing is pending. No unit can
 * begin to be responsible for someone who is not Active (#22). The request decides again.
 */
export function mayRequestTransfer(
  account: Parameters<typeof authorize>[0],
  row: PersonRow,
  pending: boolean,
): boolean {
  const decision = authorize(account, {
    permissions: REGISTRY_PERMISSIONS,
    action: TRANSFER_ACTIONS.request,
    fields: ['care'],
  });
  return (
    decision.allowed &&
    isOfUnits(decision.organizationScope, row.serviceUnitId) &&
    transferable(row, pending)
  );
}

/** Whether this reader may withdraw a request that this unit made (Spec #4 story 110). */
export function mayWithdrawTransfer(
  account: Parameters<typeof authorize>[0],
  requestingUnitId: string,
): boolean {
  const decision = authorize(account, {
    permissions: REGISTRY_PERMISSIONS,
    action: TRANSFER_ACTIONS.withdraw,
    fields: ['care'],
  });
  return decision.allowed && isOfUnits(decision.organizationScope, requestingUnitId);
}

/** Whether the person page offers this reader to transfer the Person directly: the office alone (#59). */
export const mayTransfer = (
  account: Parameters<typeof authorize>[0],
  row: PersonRow,
  pending: boolean,
): boolean =>
  authorize(account, {
    permissions: REGISTRY_PERMISSIONS,
    action: TRANSFER_DECISION_ACTIONS.perform,
    fields: ['care'],
  }).allowed && transferable(row, pending);

/** The event that tells a request was settled, and how. */
export const transferResolvedEvent = (
  c: Context<AppEnv>,
  requestId: string,
  outcome: TransferOutcome,
) =>
  c.var.outbox.event({
    ...TRANSFER_REQUEST_RESOLVED,
    aggregateId: requestId,
    // A request is settled once, so its outcome is its only version.
    aggregateVersion: 1,
    payload: { outcome },
  });
