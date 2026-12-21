import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import {
  CARE_RESPONSIBILITY_CHANGED,
  RESIDENCE_ENDED,
  SUPPORTING_CARE_UNIT_ENDED,
} from '@shared/modules/registry';
import {
  endMembershipSchema,
  endOneSchema,
  endSupportingUnitSchema,
  movedOutSchema,
} from '@shared/schemas/registration-status';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { thaiDateOf } from '../../../platform/thai-calendar';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { MOVED_OUT_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import {
  ALREADY_ENDED_THERE,
  endMembershipStatement,
  endResidenceStatement,
  endResponsibilityStatement,
  endSupportingUnitStatement,
  factsInEffect,
  type FactEnd,
  type FactsInEffect,
} from './facts-in-effect';
import { membershipEvents } from './membership-events';
import { movedOutChecklist } from './moved-out-view';
import {
  activePersonOf,
  DISPOSITION_STARTED_MEANWHILE,
  livingPersonOf,
  recordedBy,
  registryAction,
} from './person-operation';
import { statusChangeOf } from './registration-status-change';
import {
  REGISTRATION_STATUS_CHANGED_MEANWHILE,
  registrationStatusVersions,
  stillHasStatusStatement,
} from './registration-status-repository';
import { supportingUnits } from './supporting-unit-repository';

/** The actions moving out leaves in the Audit Log: each item ended is its own. */
const ACTION = {
  record: registryAction(MOVED_OUT_ACTIONS.record),
  residence: registryAction(MOVED_OUT_ACTIONS.endResidence),
  membership: registryAction(MOVED_OUT_ACTIONS.endMembership),
  responsibleUnit: registryAction(MOVED_OUT_ACTIONS.endResponsibleUnit),
  supportingUnit: registryAction(MOVED_OUT_ACTIONS.endSupportingUnit),
} satisfies Record<string, AuditedAction>;

const NOTHING_TO_END = {
  code: 'NOTHING_TO_END',
  message: 'The Person has not moved out, or this has already ended',
  status: 409,
} as const;

/** Someone else ended the item first, or the Person did not stay Moved Out. */
const ENDED_MEANWHILE: ExpectedRefusal = {
  matches: new RegExp(
    `${ALREADY_ENDED_THERE}|NOT NULL constraint failed: registry_registration_status_version\\.`,
  ),
  code: NOTHING_TO_END.code,
  message: NOTHING_TO_END.message,
};

/** What ending one item writes: its statement, and the Domain Events that say it ended. */
interface ItemEnd {
  statement: D1PreparedStatement;
  events: D1PreparedStatement[];
}

/**
 * Ends one item of the checklist as a named operation of its own, with its own audit entry and
 * event, from the day the Person left. `endOf` picks it from what is in effect, if it still is.
 */
async function endItem(
  c: Context<AppEnv>,
  audited: AuditedAction,
  endOf: (
    facts: FactsInEffect,
    personId: string,
    end: FactEnd,
    reason: string | null,
  ) => ItemEnd | null | Promise<ItemEnd | null>,
) {
  const person = await livingPersonOf(c);
  if ('refusal' in person) return refuse(c, audited, person.refusal);
  const { personId } = person.row;
  const versions = await registrationStatusVersions(c.env.DB, personId);
  // The day they left is the one Moved Out was recorded with, whatever was reversed since.
  const left =
    versions.at(-1)?.status === 'moved_out'
      ? versions.findLast(({ source }) => source === 'moved_out')
      : undefined;
  const ended =
    left &&
    (await endOf(
      await factsInEffect(c.env.DB, personId),
      personId,
      {
        endedOn: thaiDateOf(left.effectiveFrom),
        now: c.var.now(),
        deathVersion: null,
        ...recordedBy(c),
      },
      left.reason,
    ));
  if (!ended) return refuse(c, audited, { ...NOTHING_TO_END, target: personId });
  await commitChange(c.env.DB, {
    changes: [stillHasStatusStatement(c.env.DB, personId, 'moved_out'), ended.statement],
    events: ended.events,
    audit: c.var.audit,
    entry: { ...audited, outcome: 'granted', targetReference: personId },
    refusals: [ENDED_MEANWHILE, DISPOSITION_STARTED_MEANWHILE],
  });
  return c.json({ ended: true as const }, 201);
}

/**
 * Recording Moved Out (#22; #1 story 115), under the Person's session-bound handle. It changes
 * the Registration Status and nothing else; each thing that should end on leaving ends only when
 * someone confirms it here, by a named operation of its own.
 */
export const movedOutRoutes = new Hono<AppEnv>()
  .post(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, MOVED_OUT_ACTIONS.record, ACTION.record, [
      'identity',
      'residence',
      'care',
      'health',
    ]),
    checkedBody(movedOutSchema, ACTION.record),
    zValidator('json', movedOutSchema),
    async (c) => {
      const person = await activePersonOf(c);
      if ('refusal' in person) return refuse(c, ACTION.record, person.refusal);
      const { personId } = person.row;
      const { movedOutOn, reason } = c.req.valid('json');
      const change = await statusChangeOf(c, personId, {
        from: 'active',
        status: 'moved_out',
        operation: 'moved_out',
        effectiveDate: movedOutOn,
        reason,
      });
      if ('refusal' in change) return refuse(c, ACTION.record, change.refusal);
      await commitChange(c.env.DB, {
        changes: [change.statement],
        events: [change.event],
        audit: c.var.audit,
        entry: {
          ...ACTION.record,
          outcome: 'granted',
          targetReference: personId,
          reason: change.reason,
        },
        refusals: [REGISTRATION_STATUS_CHANGED_MEANWHILE],
      });
      c.header('Cache-Control', 'no-store');
      return c.json(
        {
          movedOut: true as const,
          checklist: movedOutChecklist(await factsInEffect(c.env.DB, personId)),
        },
        201,
      );
    },
  )
  .post(
    '/residence',
    requirePermission(REGISTRY_PERMISSIONS, MOVED_OUT_ACTIONS.endResidence, ACTION.residence, [
      'residence',
    ]),
    checkedBody(endOneSchema, ACTION.residence),
    zValidator('json', endOneSchema),
    (c) =>
      endItem(
        c,
        ACTION.residence,
        ({ residence }, personId, end) =>
          residence && {
            statement: endResidenceStatement(c.env.DB, personId, residence, end),
            events: [
              c.var.outbox.event({
                ...RESIDENCE_ENDED,
                aggregateId: personId,
                aggregateVersion: residence.version,
                payload: {},
              }),
            ],
          },
      ),
  )
  .post(
    '/membership',
    requirePermission(REGISTRY_PERMISSIONS, MOVED_OUT_ACTIONS.endMembership, ACTION.membership, [
      'health',
    ]),
    checkedBody(endMembershipSchema, ACTION.membership),
    zValidator('json', endMembershipSchema),
    (c) => {
      const { vulnerabilityGroup } = c.req.valid('json');
      return endItem(c, ACTION.membership, ({ memberships }, personId, end) => {
        const held = memberships.find((one) => one.vulnerabilityGroup === vulnerabilityGroup);
        return held
          ? {
              statement: endMembershipStatement(c.env.DB, personId, held, end),
              events: membershipEvents(c.var.outbox, personId, [
                { vulnerabilityGroup, version: held.version + 1, state: 'ended' },
              ]),
            }
          : null;
      });
    },
  )
  .post(
    '/responsible-unit',
    requirePermission(
      REGISTRY_PERMISSIONS,
      MOVED_OUT_ACTIONS.endResponsibleUnit,
      ACTION.responsibleUnit,
      ['care'],
    ),
    checkedBody(endOneSchema, ACTION.responsibleUnit),
    zValidator('json', endOneSchema),
    (c) =>
      endItem(
        c,
        ACTION.responsibleUnit,
        ({ responsibility }, personId, end, reason) =>
          responsibility && {
            statement: endResponsibilityStatement(c.env.DB, personId, responsibility, end, {
              source: 'moved_out',
              reason,
            }),
            events: [
              c.var.outbox.event({
                ...CARE_RESPONSIBILITY_CHANGED,
                aggregateId: personId,
                aggregateVersion: responsibility.version + 1,
                payload: {},
              }),
            ],
          },
      ),
  )
  .post(
    '/supporting-unit',
    requirePermission(
      REGISTRY_PERMISSIONS,
      MOVED_OUT_ACTIONS.endSupportingUnit,
      ACTION.supportingUnit,
      ['care'],
    ),
    checkedBody(endSupportingUnitSchema, ACTION.supportingUnit),
    zValidator('json', endSupportingUnitSchema),
    (c) => {
      const { serviceUnitId } = c.req.valid('json');
      return endItem(c, ACTION.supportingUnit, async ({ supporting }, personId, end) => {
        const unit = supporting.find((one) => one.serviceUnitId === serviceUnitId);
        if (!unit) return null;
        const before = (await supportingUnits(c.env.DB, personId)).length - supporting.length;
        return {
          statement: endSupportingUnitStatement(c.env.DB, unit, end),
          events: [
            c.var.outbox.event({
              ...SUPPORTING_CARE_UNIT_ENDED,
              aggregateId: personId,
              aggregateVersion: before + 1,
              payload: {},
            }),
          ],
        };
      });
    },
  );
