import { REGISTRATION_STATUS_CHANGED } from '@shared/modules/registry';
import { commandEventType } from '../../platform/lifecycle/lifecycle';
import type { EventSubscription, LifecycleHandler } from '../../platform/outbox/handler';
import { everythingAboutDeleted } from './disposition-repository';
import { enrollmentsEnded } from './enrollment/ended-enrollment-repository';

/**
 * What Flood does as the registry's facts change (#38). Its lists read those facts as they
 * stand, so where someone lives, whose they are and whether they are there at all need nothing
 * here: only what Flood itself holds about a Person is ended.
 */

/** What Flood does when the registry's Domain Events reach it, while it is Activated. */
export const floodEventSubscriptions: readonly EventSubscription[] = [
  {
    eventType: REGISTRATION_STATUS_CHANGED.eventType,
    // A return to Active reopens nothing: enrolling again is a decision of its own.
    handle: async ({ eventType, aggregateId, payload, occurredAt }) =>
      payload.registrationStatus === 'active'
        ? []
        : [enrollmentsEnded(aggregateId, { at: occurredAt, by: eventType })],
  },
];

/** What Flood does as a Lifecycle Command reaches it, whatever its status (DEC-008). */
export const floodLifecycleHandlers: readonly LifecycleHandler[] = [
  {
    // A confirmed death (BEH-015). The lists leave the Person out before this arrives (BEH-014).
    command: 'end-active-enrollments',
    handle: async ({ command, personId, issuedAt }) => [
      enrollmentsEnded(personId, { at: issuedAt, by: commandEventType(command) }),
    ],
  },
  {
    command: 'data-disposition',
    handle: async ({ personId }) => everythingAboutDeleted(personId),
  },
];
