import { hasStarted } from '../disposition/disposition-started';
import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { CARE_NETWORK_CHANGED } from '@shared/modules/registry';
import {
  addCaregiverSchema,
  addHealthVolunteerSchema,
  endFactSchema,
  recordNoneSchema,
  setPrimaryCaregiverSchema,
  type AddCaregiver,
} from '@shared/schemas/care-network';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf } from '../../../platform/thai-calendar';
import { CARE_NETWORK_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import {
  careNetworkFactCount,
  careNetworkMembers,
  latestPrimaryCaregiver,
  memberEndStatement,
  memberStatement,
  primaryCaregiverStatement,
  type MemberRow,
} from './care-network-repository';
import {
  ALREADY_ENDED,
  ALREADY_RECORDED,
  BEFORE_START,
  DISPOSITION_STARTED,
  DISPOSITION_STARTED_MEANWHILE,
  effectiveDateOf,
  factsChanged,
  FUTURE_DATE,
  MEMBER_NOT_FOUND,
  personOf,
  recordedBy,
  recordNone,
  registryAction,
  withdrawNone,
} from './person-operation';
import { findPerson } from './person-repository';

const ACTION = {
  addCaregiver: registryAction(CARE_NETWORK_ACTIONS.addCaregiver),
  endCaregiver: registryAction(CARE_NETWORK_ACTIONS.endCaregiver),
  setPrimaryCaregiver: registryAction(CARE_NETWORK_ACTIONS.setPrimaryCaregiver),
  recordNoCaregiver: registryAction(CARE_NETWORK_ACTIONS.recordNoCaregiver),
  addHealthVolunteer: registryAction(CARE_NETWORK_ACTIONS.addHealthVolunteer),
  endHealthVolunteer: registryAction(CARE_NETWORK_ACTIONS.endHealthVolunteer),
} satisfies Record<string, AuditedAction>;

/**
 * The Care Network of one Person, under the person's session-bound handle (#16).
 * Every change is a named operation kept with its history: nothing is edited or
 * removed, a member is ended.
 */
export const careNetworkRoutes = new Hono<AppEnv>()
  .post(
    '/caregivers',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.addCaregiver,
      ACTION.addCaregiver,
      ['care'],
    ),
    checkedBody(addCaregiverSchema, ACTION.addCaregiver),
    zValidator('json', addCaregiverSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.addCaregiver, person.refusal);
      const { row } = person;
      const input = c.req.valid('json');
      const date = effectiveDateOf(c, input.effectiveDate);
      if (date === null) {
        return refuse(c, ACTION.addCaregiver, { ...FUTURE_DATE, target: row.personId });
      }
      const effectiveFrom = effectiveTimeOn(date, c.var.now());
      const who = await caregiverOf(c, row.personId, input.who);
      if ('refusal' in who) return refuse(c, ACTION.addCaregiver, who.refusal);
      // Someone caring for them now ends No Caregiver, kept in its history.
      const withdrawal = await withdrawNone(c, row.personId, 'caregiver', date, effectiveFrom);
      if ('refusal' in withdrawal) return refuse(c, ACTION.addCaregiver, withdrawal.refusal);
      const memberId = c.var.newId();
      await commitChange(c.env.DB, {
        changes: [
          memberStatement(c.env.DB, {
            memberId,
            personId: row.personId,
            kind: 'caregiver',
            role: input.role,
            who,
            effectiveFrom,
            ...recordedBy(c),
          }),
          ...withdrawal.changes,
          ...(input.primary === true
            ? [await primaryStatement(c, row.personId, memberId, effectiveFrom)]
            : []),
        ],
        events: [await careNetworkChanged(c, row.personId)],
        audit: c.var.audit,
        entry: { ...ACTION.addCaregiver, outcome: 'granted', targetReference: row.personId },
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ added: true as const }, 201);
    },
  )
  .post(
    '/no-caregiver',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.recordNoCaregiver,
      ACTION.recordNoCaregiver,
      ['care'],
    ),
    checkedBody(recordNoneSchema, ACTION.recordNoCaregiver),
    zValidator('json', recordNoneSchema),
    (c) =>
      recordNone(c, {
        audited: ACTION.recordNoCaregiver,
        subject: 'caregiver',
        entries: async (personId) =>
          (await careNetworkMembers(c.env.DB, personId)).filter((m) => m.kind === 'caregiver'),
        inEffect: {
          code: 'CAREGIVER_IN_EFFECT',
          message: 'End every Caregiver in effect before recording No Caregiver',
          status: 409,
        },
        event: CARE_NETWORK_CHANGED,
        factCount: careNetworkFactCount,
        effectiveDate: c.req.valid('json').effectiveDate,
      }),
  )
  .post(
    '/caregivers/:member/end',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.endCaregiver,
      ACTION.endCaregiver,
      ['care'],
    ),
    checkedBody(endFactSchema, ACTION.endCaregiver),
    zValidator('json', endFactSchema),
    (c) => endMember(c, 'caregiver', ACTION.endCaregiver, c.req.valid('json').effectiveDate),
  )
  .post(
    '/caregivers/:member/primary',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.setPrimaryCaregiver,
      ACTION.setPrimaryCaregiver,
      ['care'],
    ),
    checkedBody(setPrimaryCaregiverSchema, ACTION.setPrimaryCaregiver),
    zValidator('json', setPrimaryCaregiverSchema),
    async (c) => {
      const audited = ACTION.setPrimaryCaregiver;
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, audited, person.refusal);
      const { row } = person;
      const memberId = await c.var.handles.resolve(
        'care-network-member',
        c.req.param('member') ?? '',
      );
      const member = (await careNetworkMembers(c.env.DB, row.personId)).find(
        (m) => m.memberId === memberId && m.kind === 'caregiver',
      );
      if (!member) return refuse(c, audited, { ...MEMBER_NOT_FOUND, target: row.personId });
      if (member.endedFrom !== null) {
        return refuse(c, audited, { ...ALREADY_ENDED, target: row.personId });
      }
      if ((await latestPrimaryCaregiver(c.env.DB, row.personId))?.memberId === member.memberId) {
        return refuse(c, audited, { ...ALREADY_RECORDED, target: row.personId });
      }
      const date = effectiveDateOf(c, c.req.valid('json').effectiveDate);
      if (date === null) return refuse(c, audited, { ...FUTURE_DATE, target: row.personId });
      if (date < thaiDateOf(member.effectiveFrom)) {
        return refuse(c, audited, { ...BEFORE_START, target: row.personId });
      }
      const effectiveFrom = effectiveTimeOn(date, c.var.now(), member.effectiveFrom);
      await commitChange(c.env.DB, {
        changes: [await primaryStatement(c, row.personId, member.memberId, effectiveFrom)],
        events: [await careNetworkChanged(c, row.personId)],
        audit: c.var.audit,
        entry: { ...audited, outcome: 'granted', targetReference: row.personId },
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ set: true as const });
    },
  )
  .post(
    '/health-volunteers',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.addHealthVolunteer,
      ACTION.addHealthVolunteer,
      ['care'],
    ),
    checkedBody(addHealthVolunteerSchema, ACTION.addHealthVolunteer),
    zValidator('json', addHealthVolunteerSchema),
    async (c) => {
      const audited = ACTION.addHealthVolunteer;
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, audited, person.refusal);
      const { row } = person;
      const input = c.req.valid('json');
      const date = effectiveDateOf(c, input.effectiveDate);
      if (date === null) return refuse(c, audited, { ...FUTURE_DATE, target: row.personId });
      await commitChange(c.env.DB, {
        changes: [
          memberStatement(c.env.DB, {
            memberId: c.var.newId(),
            personId: row.personId,
            kind: 'health_volunteer',
            role: null,
            who: { name: input.name },
            effectiveFrom: effectiveTimeOn(date, c.var.now()),
            ...recordedBy(c),
          }),
        ],
        events: [await careNetworkChanged(c, row.personId)],
        audit: c.var.audit,
        entry: { ...audited, outcome: 'granted', targetReference: row.personId },
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ added: true as const }, 201);
    },
  )
  .post(
    '/health-volunteers/:member/end',
    requirePermission(
      REGISTRY_PERMISSIONS,
      CARE_NETWORK_ACTIONS.endHealthVolunteer,
      ACTION.endHealthVolunteer,
      ['care'],
    ),
    checkedBody(endFactSchema, ACTION.endHealthVolunteer),
    zValidator('json', endFactSchema),
    (c) =>
      endMember(
        c,
        'health_volunteer',
        ACTION.endHealthVolunteer,
        c.req.valid('json').effectiveDate,
      ),
  );

/**
 * Who a new Caregiver is: a name as written, or a Person in the caller's scope,
 * linked so they are never retyped (GLOSSARY: Caregiver). A Person out of reach
 * is answered as none.
 */
async function caregiverOf(
  c: Context<AppEnv>,
  personId: string,
  who: AddCaregiver['who'],
): Promise<{ name: string } | { personId: string } | { refusal: Refusal }> {
  if ('name' in who) return { name: who.name };
  const linkedId = await c.var.handles.resolve('person', who.person);
  const linked = linkedId ? await findPerson(c.env.DB, linkedId, c.var.organizationScope) : null;
  // Nobody is their own Caregiver.
  if (!linked || linked.personId === personId) {
    return {
      refusal: {
        code: 'LINKED_PERSON_NOT_FOUND',
        message: 'No such Person in reach to link as a Caregiver',
        status: 422,
        target: personId,
      },
    };
  }
  if (await hasStarted(c.env.DB, linked.personId)) {
    return { refusal: { ...DISPOSITION_STARTED, target: linked.personId } };
  }
  const members = await careNetworkMembers(c.env.DB, personId);
  if (members.some((m) => m.linkedPersonId === linked.personId && m.endedFrom === null)) {
    return {
      refusal: {
        code: 'ALREADY_IN_CARE_NETWORK',
        message: 'This Person is already a Caregiver in effect',
        status: 409,
        target: personId,
      },
    };
  }
  return { personId: linked.personId };
}

/** The next Primary Caregiver version, naming `memberId`: whoever was primary is no longer. */
async function primaryStatement(
  c: Context<AppEnv>,
  personId: string,
  memberId: string,
  effectiveFrom: string,
) {
  const before = await latestPrimaryCaregiver(c.env.DB, personId);
  return primaryCaregiverStatement(c.env.DB, personId, {
    version: (before?.version ?? 0) + 1,
    memberId,
    effectiveFrom,
    ...recordedBy(c),
  });
}

/**
 * Ends one member of the Care Network (#1 story 106): from a day on or after they
 * joined, never after today. Ending the last Caregiver establishes nothing: the
 * Person is Caregiver Not Recorded until someone records who cares for them.
 */
async function endMember(
  c: Context<AppEnv>,
  kind: MemberRow['kind'],
  audited: AuditedAction,
  effectiveDate: string | undefined,
) {
  const person = await personOf(c);
  if ('refusal' in person) return refuse(c, audited, person.refusal);
  const { row } = person;
  const memberId = await c.var.handles.resolve('care-network-member', c.req.param('member') ?? '');
  const member = (await careNetworkMembers(c.env.DB, row.personId)).find(
    (m) => m.memberId === memberId && m.kind === kind,
  );
  if (!member) return refuse(c, audited, { ...MEMBER_NOT_FOUND, target: row.personId });
  if (member.endedFrom !== null) {
    return refuse(c, audited, { ...ALREADY_ENDED, target: row.personId });
  }
  const date = effectiveDateOf(c, effectiveDate);
  if (date === null) return refuse(c, audited, { ...FUTURE_DATE, target: row.personId });
  if (date < thaiDateOf(member.effectiveFrom)) {
    return refuse(c, audited, { ...BEFORE_START, target: row.personId });
  }
  await commitChange(c.env.DB, {
    changes: [
      memberEndStatement(c.env.DB, member.memberId, {
        effectiveFrom: effectiveTimeOn(date, c.var.now(), member.effectiveFrom),
        ...recordedBy(c),
      }),
    ],
    events: [await careNetworkChanged(c, row.personId)],
    audit: c.var.audit,
    entry: { ...audited, outcome: 'granted', targetReference: row.personId },
    // Two ends at once: the second finds the first already written.
    refusals: [
      DISPOSITION_STARTED_MEANWHILE,
      { matches: /UNIQUE constraint failed: registry_care_network_member_end\./, ...ALREADY_ENDED },
    ],
  });
  return c.json({ ended: true as const });
}

/** The event every Care Network change writes, with the next version for the Person. */
const careNetworkChanged = (c: Context<AppEnv>, personId: string) =>
  factsChanged(c, CARE_NETWORK_CHANGED, personId, careNetworkFactCount);
