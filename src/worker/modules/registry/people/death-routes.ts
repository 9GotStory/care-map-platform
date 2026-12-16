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
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { DEATH_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { addressView } from './address-view';
import { CARE_CHANGED, careInEffect, careSeen, endCareStatements } from './death-repository';
import { membershipEvents } from './membership-events';
import {
  effectiveDateOf,
  FUTURE_DATE,
  PERSON_DECEASED,
  personOf,
  recordedBy,
  registryAction,
} from './person-operation';
import { responsibleUnitOf } from './person-repository';
import { vitalStatusStatement, vitalStatusVersions } from './vital-status-repository';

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
} as const;

/** Nobody dies before they were born: one of the two dates is wrong. */
const BEFORE_BIRTH = {
  code: 'BEFORE_BIRTH',
  message: 'A death is dated on or after the Date of Birth',
  status: 422,
} as const;

/** Another operation wrote the Person's Vital Status first; this one is not saved. */
const VITAL_STATUS_CHANGED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_vital_status_version\./,
  code: 'VITAL_STATUS_CHANGED',
  message: 'The Vital Status changed while this was being recorded',
};

/**
 * Recording and correcting a death (#21; ADR-0008), under the Person's session-bound
 * handle: each a named operation, saved whole with its audit entry and Domain Event.
 */
export const deathRoutes = new Hono<AppEnv>()
  .post(
    '/death-report',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.report, ACTION.report, ['identity']),
    checkedBody(deathReportSchema, ACTION.report),
    zValidator('json', deathReportSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.report, person.refusal);
      const { personId, vitalStatus } = person.row;
      if (vitalStatus !== 'alive') {
        return refuse(c, ACTION.report, {
          ...(vitalStatus === 'deceased' ? PERSON_DECEASED : ALREADY_REPORTED),
          target: personId,
        });
      }
      const recorded = recordedBy(c);
      const version = ((await vitalStatusVersions(c.env.DB, personId)).at(-1)?.version ?? 0) + 1;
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
        refusals: [VITAL_STATUS_CHANGED],
      });
      return c.json({ reported: true as const }, 201);
    },
  )
  .get(
    '/death-consequences',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.preview, ACTION.preview, CARE_FIELDS),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.preview, person.refusal);
      const { personId, vitalStatus } = person.row;
      if (vitalStatus === 'deceased') {
        return refuse(c, ACTION.preview, { ...PERSON_DECEASED, target: personId });
      }
      const care = await careInEffect(c.env.DB, personId);
      await c.var.audit.record({
        ...ACTION.preview,
        outcome: 'granted',
        targetReference: personId,
      });
      c.header('Cache-Control', 'no-store');
      return c.json({
        consequences: {
          memberships: care.memberships.map(({ vulnerabilityGroup }) => vulnerabilityGroup),
          residence: care.dwelling && addressView(care.dwelling),
          responsibleUnit: responsibleUnitOf({
            serviceUnitId: care.responsibility?.serviceUnitId ?? null,
            serviceUnitName: care.responsibility?.name ?? null,
          }),
          supportingUnits: care.supporting.map(({ serviceUnitId, name }) => ({
            serviceUnitId,
            name,
          })),
        },
        seen: await careSeen(care),
      });
    },
  )
  .post(
    '/death',
    requirePermission(REGISTRY_PERMISSIONS, DEATH_ACTIONS.confirm, ACTION.confirm, CARE_FIELDS),
    checkedBody(deathConfirmationSchema, ACTION.confirm),
    zValidator('json', deathConfirmationSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.confirm, person.refusal);
      const { personId, vitalStatus, birthDate } = person.row;
      if (vitalStatus === 'deceased') {
        return refuse(c, ACTION.confirm, { ...PERSON_DECEASED, target: personId });
      }
      const { diedOn, source, seen } = c.req.valid('json');
      if (effectiveDateOf(c, diedOn) === null) {
        return refuse(c, ACTION.confirm, { ...FUTURE_DATE, target: personId });
      }
      // A birth date known to the year alone is compared by the year.
      if (birthDate !== null && diedOn.slice(0, birthDate.length) < birthDate) {
        return refuse(c, ACTION.confirm, { ...BEFORE_BIRTH, target: personId });
      }
      const care = await careInEffect(c.env.DB, personId);
      if (seen !== (await careSeen(care))) {
        return refuse(c, ACTION.confirm, {
          code: CARE_CHANGED.code,
          message: CARE_CHANGED.message,
          status: 409,
          target: personId,
        });
      }
      const now = c.var.now();
      const recorded = recordedBy(c);
      const version = ((await vitalStatusVersions(c.env.DB, personId)).at(-1)?.version ?? 0) + 1;
      const outbox = c.var.outbox;
      await commitChange(c.env.DB, {
        changes: [
          ...endCareStatements(c.env.DB, personId, care, {
            ...recorded,
            diedOn,
            now,
            deathVersion: version,
          }),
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
            c,
            personId,
            care.memberships.map((held) => ({
              ...held,
              version: held.version + 1,
              state: 'ended' as const,
            })),
          ),
          ...(care.responsibility === null
            ? []
            : [
                outbox.event({
                  ...CARE_RESPONSIBILITY_CHANGED,
                  aggregateId: personId,
                  aggregateVersion: care.responsibility.version + 1,
                  payload: {},
                }),
              ]),
          outbox.event({
            ...DEATH_CONFIRMED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.confirm, outcome: 'granted', targetReference: personId },
        refusals: [VITAL_STATUS_CHANGED, CARE_CHANGED],
      });
      return c.json({ confirmed: true as const }, 201);
    },
  );
