import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { setInactiveSchema } from '@shared/schemas/registration-status';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { INACTIVE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { membershipHistoryOf } from './adl';
import { membershipVersions } from './adl-repository';
import { activePersonOf, registryAction, STATUS_FORBIDS } from './person-operation';
import { statusChangeOf } from './registration-status-change';
import {
  conditionsSeen,
  conditionsUnchangedStatement,
  REGISTRATION_STATUS_CHANGED_MEANWHILE,
} from './registration-status-repository';
import { temporaryReasonsOf } from './temporary-reason-repository';

const SET_INACTIVE = registryAction(INACTIVE_ACTIONS.set);

/** A membership in effect explains the registration, so nobody in one is Inactive (GLOSSARY). */
const MEMBERSHIP_IN_EFFECT = {
  code: 'MEMBERSHIP_IN_EFFECT',
  message: 'A Vulnerability Membership is in effect',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** A temporary reason is a reason to stay Active until the Module that gave it ends it (#114). */
const TEMPORARY_REASON_STANDS = {
  code: 'TEMPORARY_REASON_STANDS',
  message: 'A temporary reason for being in the registry still stands',
  status: 409,
  auditedAs: STATUS_FORBIDS,
} as const;

/** Nobody was Inactive on a day a membership explained them. */
const BEFORE_MEMBERSHIP_ENDED = {
  code: 'BEFORE_MEMBERSHIP_ENDED',
  message: 'Inactive is dated on or after the day the last Vulnerability Membership ended',
  status: 422,
} as const;

/**
 * Set Inactive (#22; GLOSSARY), under the Person's session-bound handle: the District Health
 * Office found no reason for them to stay Active. Nothing else changes.
 */
export const inactiveRoutes = new Hono<AppEnv>().post(
  '/inactive',
  requirePermission(REGISTRY_PERMISSIONS, INACTIVE_ACTIONS.set, SET_INACTIVE, [
    'identity',
    'health',
  ]),
  checkedBody(setInactiveSchema, SET_INACTIVE),
  zValidator('json', setInactiveSchema),
  async (c) => {
    const person = await activePersonOf(c);
    if ('refusal' in person) return refuse(c, SET_INACTIVE, person.refusal);
    const { personId } = person.row;
    const seen = await conditionsSeen(c.env.DB, personId);
    const memberships = membershipHistoryOf(await membershipVersions(c.env.DB, personId));
    if (memberships.current.length > 0) {
      return refuse(c, SET_INACTIVE, { ...MEMBERSHIP_IN_EFFECT, target: personId });
    }
    if ((await temporaryReasonsOf(c.env.DB, personId)).some(({ ended }) => !ended)) {
      return refuse(c, SET_INACTIVE, { ...TEMPORARY_REASON_STANDS, target: personId });
    }
    const { inactiveFrom, reason } = c.req.valid('json');
    if (memberships.earlier.some(({ to }) => inactiveFrom < to)) {
      return refuse(c, SET_INACTIVE, { ...BEFORE_MEMBERSHIP_ENDED, target: personId });
    }
    const change = await statusChangeOf(c, personId, {
      from: 'active',
      status: 'inactive',
      operation: 'set_inactive',
      effectiveDate: inactiveFrom,
      reason,
    });
    if ('refusal' in change) return refuse(c, SET_INACTIVE, change.refusal);
    await commitChange(c.env.DB, {
      changes: [conditionsUnchangedStatement(c.env.DB, personId, seen), change.statement],
      events: [change.event],
      audit: c.var.audit,
      entry: {
        ...SET_INACTIVE,
        outcome: 'granted',
        targetReference: personId,
        reason: change.reason,
      },
      refusals: [REGISTRATION_STATUS_CHANGED_MEANWHILE],
    });
    return c.json({ inactive: true as const }, 201);
  },
);
