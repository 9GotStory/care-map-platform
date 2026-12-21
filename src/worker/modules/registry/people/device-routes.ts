import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { MEDICAL_DEVICE_DEPENDENCY_CHANGED } from '@shared/modules/registry';
import { endFactSchema, recordNoneSchema } from '@shared/schemas/care-network';
import { addDeviceSchema } from '@shared/schemas/medical-device';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf } from '../../../platform/thai-calendar';
import { DEVICE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import {
  deviceEndStatement,
  deviceEntries,
  deviceFactCount,
  deviceStatement,
} from './device-repository';
import {
  ALREADY_ENDED,
  BEFORE_START,
  DISPOSITION_STARTED_MEANWHILE,
  effectiveDateOf,
  factsChanged,
  FUTURE_DATE,
  personOf,
  recordedBy,
  recordNone,
  registryAction,
  withdrawNone,
} from './person-operation';

const ACTION = {
  add: registryAction(DEVICE_ACTIONS.add),
  end: registryAction(DEVICE_ACTIONS.end),
  recordNoDevice: registryAction(DEVICE_ACTIONS.recordNoDevice),
} satisfies Record<string, AuditedAction>;

/**
 * The Medical Device Dependency of one Person, under the person's session-bound
 * handle (#16; #1 story 108). A device is added and ended, never edited; No Device
 * is a fact of its own, never the same as nothing recorded.
 */
export const deviceRoutes = new Hono<AppEnv>()
  .post(
    '/devices',
    requirePermission(REGISTRY_PERMISSIONS, DEVICE_ACTIONS.add, ACTION.add, ['health']),
    checkedBody(addDeviceSchema, ACTION.add),
    zValidator('json', addDeviceSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.add, person.refusal);
      const { row } = person;
      const input = c.req.valid('json');
      const date = effectiveDateOf(c, input.effectiveDate);
      if (date === null) return refuse(c, ACTION.add, { ...FUTURE_DATE, target: row.personId });
      const effectiveFrom = effectiveTimeOn(date, c.var.now());
      const entries = await deviceEntries(c.env.DB, row.personId);
      if (entries.some((e) => e.device === input.device && e.endedFrom === null)) {
        return refuse(c, ACTION.add, {
          code: 'DEVICE_IN_EFFECT',
          message: 'The Person already relies on this device',
          status: 409,
          target: row.personId,
        });
      }
      // Relying on a device now ends No Device, kept in its history.
      const withdrawal = await withdrawNone(c, row.personId, 'device', date, effectiveFrom);
      if ('refusal' in withdrawal) return refuse(c, ACTION.add, withdrawal.refusal);
      await commitChange(c.env.DB, {
        changes: [
          deviceStatement(c.env.DB, {
            entryId: c.var.newId(),
            personId: row.personId,
            device: input.device,
            effectiveFrom,
            ...recordedBy(c),
          }),
          ...withdrawal.changes,
        ],
        events: [await deviceChanged(c, row.personId)],
        audit: c.var.audit,
        entry: { ...ACTION.add, outcome: 'granted', targetReference: row.personId },
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ added: true as const }, 201);
    },
  )
  .post(
    '/no-device',
    requirePermission(REGISTRY_PERMISSIONS, DEVICE_ACTIONS.recordNoDevice, ACTION.recordNoDevice, [
      'health',
    ]),
    checkedBody(recordNoneSchema, ACTION.recordNoDevice),
    zValidator('json', recordNoneSchema),
    (c) =>
      recordNone(c, {
        audited: ACTION.recordNoDevice,
        subject: 'device',
        entries: (personId) => deviceEntries(c.env.DB, personId),
        inEffect: {
          code: 'DEVICE_IN_EFFECT',
          message: 'End every device in effect before recording No Device',
          status: 409,
        },
        event: MEDICAL_DEVICE_DEPENDENCY_CHANGED,
        factCount: deviceFactCount,
        effectiveDate: c.req.valid('json').effectiveDate,
      }),
  )
  .post(
    '/devices/:entry/end',
    requirePermission(REGISTRY_PERMISSIONS, DEVICE_ACTIONS.end, ACTION.end, ['health']),
    checkedBody(endFactSchema, ACTION.end),
    zValidator('json', endFactSchema),
    async (c) => {
      const audited = ACTION.end;
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, audited, person.refusal);
      const { row } = person;
      const entryId = await c.var.handles.resolve('device-dependency', c.req.param('entry'));
      const entry = (await deviceEntries(c.env.DB, row.personId)).find(
        (e) => e.entryId === entryId,
      );
      if (!entry) {
        return refuse(c, audited, {
          code: 'DEVICE_NOT_FOUND',
          message: 'No such Medical Device Dependency of this Person',
          status: 404,
          target: row.personId,
        });
      }
      if (entry.endedFrom !== null) {
        return refuse(c, audited, { ...ALREADY_ENDED, target: row.personId });
      }
      const date = effectiveDateOf(c, c.req.valid('json').effectiveDate);
      if (date === null) return refuse(c, audited, { ...FUTURE_DATE, target: row.personId });
      if (date < thaiDateOf(entry.effectiveFrom)) {
        return refuse(c, audited, { ...BEFORE_START, target: row.personId });
      }
      // Ending the last device establishes nothing: No Device is recorded on its own.
      await commitChange(c.env.DB, {
        changes: [
          deviceEndStatement(c.env.DB, entry.entryId, {
            effectiveFrom: effectiveTimeOn(date, c.var.now(), entry.effectiveFrom),
            ...recordedBy(c),
          }),
        ],
        events: [await deviceChanged(c, row.personId)],
        audit: c.var.audit,
        entry: { ...audited, outcome: 'granted', targetReference: row.personId },
        // Two ends at once: the second finds the first already written.
        refusals: [
          DISPOSITION_STARTED_MEANWHILE,
          {
            matches: /UNIQUE constraint failed: registry_device_dependency_end\./,
            ...ALREADY_ENDED,
          },
        ],
      });
      return c.json({ ended: true as const });
    },
  );

/** The event every Medical Device Dependency change writes, with the next version. */
const deviceChanged = (c: Context<AppEnv>, personId: string) =>
  factsChanged(c, MEDICAL_DEVICE_DEPENDENCY_CHANGED, personId, deviceFactCount);
