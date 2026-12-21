import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { CONTACT_NUMBERS_CHANGED } from '@shared/modules/registry';
import { addContactNumberSchema, endContactNumberSchema } from '@shared/schemas/contact-number';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf } from '../../../platform/thai-calendar';
import { CONTACT_NUMBER_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { careNetworkMembers } from './care-network-repository';
import {
  contactNumberEndStatement,
  contactNumberFactCount,
  contactNumbersFor,
  contactNumberStatement,
} from './contact-number-repository';
import {
  ALREADY_ENDED,
  BEFORE_START,
  DISPOSITION_STARTED_MEANWHILE,
  effectiveDateOf,
  factsChanged,
  FUTURE_DATE,
  MEMBER_NOT_FOUND,
  personOf,
  recordedBy,
  registryAction,
} from './person-operation';
import { findPerson } from './person-repository';

const ACTION = {
  add: registryAction(CONTACT_NUMBER_ACTIONS.add),
  end: registryAction(CONTACT_NUMBER_ACTIONS.end),
} satisfies Record<string, AuditedAction>;

/**
 * Contact numbers on one Person's page, under the person's session-bound handle
 * (#16; #1 story 109): the Person's own and their Care Network's, so responders
 * can reach them. Behind Field-level Access to contact numbers (ADR-0009). A
 * number is added and ended, never edited, and never written to a log or an event.
 */
export const contactNumberRoutes = new Hono<AppEnv>()
  .post(
    '/contact-numbers',
    requirePermission(REGISTRY_PERMISSIONS, CONTACT_NUMBER_ACTIONS.add, ACTION.add, ['contact']),
    checkedBody(addContactNumberSchema, ACTION.add),
    zValidator('json', addContactNumberSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.add, person.refusal);
      const { row } = person;
      const input = c.req.valid('json');
      const date = effectiveDateOf(c, input.effectiveDate);
      if (date === null) return refuse(c, ACTION.add, { ...FUTURE_DATE, target: row.personId });
      let holder: { personId: string; memberId: string | null } = {
        personId: row.personId,
        memberId: null,
      };
      if (input.owner.kind === 'member') {
        const memberId = await c.var.handles.resolve('care-network-member', input.owner.handle);
        const member = (await careNetworkMembers(c.env.DB, row.personId)).find(
          (m) => m.memberId === memberId && m.endedFrom === null,
        );
        if (!member) return refuse(c, ACTION.add, { ...MEMBER_NOT_FOUND, target: row.personId });
        // A linked Caregiver's number is their own Person's, never retyped here.
        holder =
          member.linkedPersonId === null
            ? { personId: row.personId, memberId: member.memberId }
            : { personId: member.linkedPersonId, memberId: null };
        if (
          member.linkedPersonId !== null &&
          !(await findPerson(c.env.DB, member.linkedPersonId, c.var.organizationScope))
        ) {
          return refuse(c, ACTION.add, { ...MEMBER_NOT_FOUND, target: row.personId });
        }
      }
      await commitChange(c.env.DB, {
        changes: [
          contactNumberStatement(c.env.DB, {
            numberId: c.var.newId(),
            ...holder,
            number: input.number,
            effectiveFrom: effectiveTimeOn(date, c.var.now()),
            ...recordedBy(c),
          }),
        ],
        events: [await numbersChanged(c, holder.personId)],
        audit: c.var.audit,
        entry: { ...ACTION.add, outcome: 'granted', targetReference: holder.personId },
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ added: true as const }, 201);
    },
  )
  .post(
    '/contact-numbers/:number/end',
    requirePermission(REGISTRY_PERMISSIONS, CONTACT_NUMBER_ACTIONS.end, ACTION.end, ['contact']),
    checkedBody(endContactNumberSchema, ACTION.end),
    zValidator('json', endContactNumberSchema),
    async (c) => {
      const person = await personOf(c);
      if ('refusal' in person) return refuse(c, ACTION.end, person.refusal);
      const { row } = person;
      const numberId = await c.var.handles.resolve('contact-number', c.req.param('number'));
      // A linked Caregiver's own number is in use here only for whoever reaches their Person.
      const number = (
        await contactNumbersFor(c.env.DB, c.var.organizationScope, row.personId)
      ).find((n) => n.numberId === numberId);
      if (!number) {
        return refuse(c, ACTION.end, {
          code: 'NUMBER_NOT_FOUND',
          message: 'No such contact number in use on this page',
          status: 404,
          target: row.personId,
        });
      }
      const date = effectiveDateOf(c, c.req.valid('json').effectiveDate);
      if (date === null) return refuse(c, ACTION.end, { ...FUTURE_DATE, target: row.personId });
      if (date < thaiDateOf(number.effectiveFrom)) {
        return refuse(c, ACTION.end, { ...BEFORE_START, target: row.personId });
      }
      await commitChange(c.env.DB, {
        changes: [
          contactNumberEndStatement(c.env.DB, number.numberId, {
            effectiveFrom: effectiveTimeOn(date, c.var.now(), number.effectiveFrom),
            ...recordedBy(c),
          }),
        ],
        events: [await numbersChanged(c, number.personId)],
        audit: c.var.audit,
        entry: { ...ACTION.end, outcome: 'granted', targetReference: number.personId },
        // Two ends at once: the second finds the first already written.
        refusals: [
          DISPOSITION_STARTED_MEANWHILE,
          { matches: /UNIQUE constraint failed: registry_contact_number_end\./, ...ALREADY_ENDED },
        ],
      });
      return c.json({ ended: true as const });
    },
  );

/** The event every contact number change writes, about the Person whose record holds it. */
const numbersChanged = (c: Context<AppEnv>, personId: string) =>
  factsChanged(c, CONTACT_NUMBERS_CHANGED, personId, contactNumberFactCount);
