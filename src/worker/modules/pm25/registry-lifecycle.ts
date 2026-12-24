import { REGISTRATION_STATUS_CHANGED } from '@shared/modules/registry';
import { REGISTRATION_STATUSES } from '@shared/schemas/person';
import { z } from 'zod';
import type { EventSubscription, LifecycleHandler } from '../../platform/outbox/handler';
import { everythingAboutDeleted } from './disposition-repository';
import { enrollmentEnded } from './enrollment/ended-enrollment-repository';

/**
 * What PM2.5 does as the registry's facts change (#52). Its follow-up list reads those facts as
 * they stand, so whoever left is off it at once: only what PM2.5 itself holds about them is ended.
 */

const registrationStatusSchema = z.enum(REGISTRATION_STATUSES);

/** What PM2.5 does when the registry's Domain Events reach it, while it is Activated. */
export const pm25EventSubscriptions: readonly EventSubscription[] = [
  {
    eventType: REGISTRATION_STATUS_CHANGED.eventType,
    // A return to Active reopens nothing: enrolling again is a decision of its own.
    handle: async ({ aggregateId, payload, occurredAt }) => {
      const status = registrationStatusSchema.parse(payload.registrationStatus);
      return status === 'active'
        ? []
        : [enrollmentEnded(aggregateId, { at: occurredAt, because: status })];
    },
  },
];

/** What PM2.5 does as a Lifecycle Command reaches it, whatever its status (DEC-008). */
export const pm25LifecycleHandlers: readonly LifecycleHandler[] = [
  {
    // A confirmed death (BEH-015). The list leaves the Person out before this arrives (BEH-014).
    command: 'end-active-enrollments',
    handle: async ({ personId, issuedAt }) => [
      enrollmentEnded(personId, { at: issuedAt, because: 'deceased' }),
    ],
  },
  {
    command: 'data-disposition',
    handle: async ({ personId }) => everythingAboutDeleted(personId),
  },
];
