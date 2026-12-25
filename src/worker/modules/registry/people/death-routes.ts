import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  CARE_RESPONSIBILITY_CHANGED,
  DEATH_CONFIRMED,
  DEATH_REPORTED,
} from '@shared/modules/registry';
import { deathConfirmationSchema, deathReportSchema } from '@shared/schemas/death';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { effectiveTimeOn } from '../../../platform/thai-calendar';
import { commitChange } from '../../../platform/transactions';
import { DEATH_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { seenToken } from '../seen-token';
import { FACTS_CHANGED, endFactsStatements } from './death-repository';
import { factsInEffect, factsSeen, type FactsInEffect } from './facts-in-effect';
import { factsView } from './facts-view';
import { membershipEvents } from './membership-events';
import {
  DISPOSITION_STARTED_MEANWHILE,
  effectiveDateOf,
  FUTURE_DATE,
  livingPersonOf,
  recordedBy,
  registryAction,
  STATUS_FORBIDS,
} from './person-operation';
import {
  cancelledTransfersSeen,
  cancelledTransfersView,
  cancelTransfers,
  PENDING_TRANSFERS_CHANGED,
} from './transfer-cancellation';
import { pendingTransferRequests, type TransferRequestRow } from './transfer-repository';
import {
  nextVitalStatusVersion,
  VITAL_STATUS_CHANGED,
  vitalStatusStatement,
} from './vital-status-repository';

/** The actions recording a death leaves in the Audit Log. */
const ACTION = {
  report: registryAction(DEATH_ACTIONS.report),
  preview: registryAction(DEATH_ACTIONS.preview),
  confirm: registryAction(DEATH_ACTIONS.confirm),
} satisfies Record<string, AuditedAction>;

/** What a confirmed death ends reaches every part of the record. */
const CARE_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/** Nobody knows whether the Person is alive: another report adds nothing. */
const ALREADY_REPORTED = {
  code: 'ALREADY_REPORTED',
  message: 'The Vital Status is already unknown',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** Nobody dies before they were born: one of the two dates is wrong. */
const BEFORE_BIRTH = {
  code: 'BEFORE_BIRTH',
  message: 'A death is dated on or after the Date of Birth',
  status: 422,
} as const;

/** What a death would end and cancel, as the opaque token it is confirmed with. */
const deathSeen = async (facts: FactsInEffect, pending: readonly TransferRequestRow[]) =>
  seenToken([await factsSeen(facts), ...cancelledTransfersSeen(pending)]);

/**
 * Reporting and confirming a death (#21; ADR-0008), under the Person's session-bound
 * handle: each a named operation, saved whole with its audit entry and Domain Event.
 */
export const deathRoutes = new Hono<AppEnv>()
  .post(
    '/death-report',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.report, ACTION.report, ['identity']),
    checkedBody(deathReportSchema, ACTION.report),
    zValidator('json', deathReportSchema),
    async (c) => {
      const person = await livingPersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.report, person.refusal);
      const { personId, vitalStatus } = person.row;
      if (vitalStatus === 'unknown') {
        return refuse(c, ACTION.report, { ...ALREADY_REPORTED, target: personId });
      }
      const recorded = recordedBy(c);
      const version = await nextVitalStatusVersion(c.env.DB, personId);
      await commitChange(c.env.DB, {
        changes: [
          vitalStatusStatement(c.env.DB, personId, {
            version,
            status: 'unknown',
            effectiveFrom: recorded.recordedAt,
            source: c.req.valid('json').source,
            operation: 'death_report',
            reason: null,
            ...recorded,
          }),
        ],
        events: [
          c.var.outbox.event({
            ...DEATH_REPORTED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.report, outcome: 'granted', targetReference: personId },
        refusals: [VITAL_STATUS_CHANGED, DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ reported: true as const }, 201);
    },
  )
  .get(
    '/death-consequences',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.preview, ACTION.preview, CARE_FIELDS),
    async (c) => {
      const person = await livingPersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.preview, person.refusal);
      const { personId } = person.row;
      const facts = await factsInEffect(c.env.DB, personId);
      const pending = await pendingTransferRequests(c.env.DB, personId);
      await c.var.audit.record({
        ...ACTION.preview,
        outcome: 'granted',
        targetReference: personId,
      });
      c.header('Cache-Control', 'no-store');
      return c.json({
        consequences: {
          ...factsView(facts),
          cancelsTransfers: cancelledTransfersView(pending),
          // With the Care Responsibility ended, only the office still reaches the Person (ADR-0009).
          endsYourAccess: c.var.organizationScope.kind === 'service-units',
        },
        seen: await deathSeen(facts, pending),
      });
    },
  )
  .post(
    '/death',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.confirm, ACTION.confirm, CARE_FIELDS),
    checkedBody(deathConfirmationSchema, ACTION.confirm),
    zValidator('json', deathConfirmationSchema),
    async (c) => {
      const person = await livingPersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.confirm, person.refusal);
      const { personId, birthDate } = person.row;
      const { diedOn, source, seen } = c.req.valid('json');
      if (effectiveDateOf(c, diedOn) === null) {
        return refuse(c, ACTION.confirm, { ...FUTURE_DATE, target: personId });
      }
      // A birth date known to the year alone is compared by the year.
      if (birthDate !== null && diedOn.slice(0, birthDate.length) < birthDate) {
        return refuse(c, ACTION.confirm, { ...BEFORE_BIRTH, target: personId });
      }
      const facts = await factsInEffect(c.env.DB, personId);
      const pending = await pendingTransferRequests(c.env.DB, personId);
      if (seen !== (await deathSeen(facts, pending))) {
        return refuse(c, ACTION.confirm, {
          code: FACTS_CHANGED.code,
          message: FACTS_CHANGED.message,
          status: 409,
          target: personId,
        });
      }
      const now = c.var.now();
      const recorded = recordedBy(c);
      const version = await nextVitalStatusVersion(c.env.DB, personId);
      const outbox = c.var.outbox;
      const cancelled = cancelTransfers(c, personId, pending, 'deceased');
      await commitChange(c.env.DB, {
        changes: [
          ...endFactsStatements(c.env.DB, personId, facts, {
            ...recorded,
            diedOn,
            now,
            deathVersion: version,
          }),
          ...cancelled.changes,
          vitalStatusStatement(c.env.DB, personId, {
            version,
            status: 'deceased',
            effectiveFrom: effectiveTimeOn(diedOn, now),
            source,
            operation: 'death_confirmation',
            reason: null,
            ...recorded,
          }),
        ],
        events: [
          ...membershipEvents(
            c.var.outbox,
            personId,
            facts.memberships.map((held) => ({
              ...held,
              version: held.version + 1,
              state: 'ended' as const,
            })),
          ),
          ...(facts.responsibility === null
            ? []
            : [
                outbox.event({
                  ...CARE_RESPONSIBILITY_CHANGED,
                  aggregateId: personId,
                  aggregateVersion: facts.responsibility.version + 1,
                  payload: {},
                }),
              ]),
          ...cancelled.events,
          outbox.event({
            ...DEATH_CONFIRMED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.confirm, outcome: 'granted', targetReference: personId },
        alsoEntries: cancelled.entries,
        refusals: [
          VITAL_STATUS_CHANGED,
          FACTS_CHANGED,
          PENDING_TRANSFERS_CHANGED,
          DISPOSITION_STARTED_MEANWHILE,
        ],
      });
      return c.json({ confirmed: true as const }, 201);
    },
  );
