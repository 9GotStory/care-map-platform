import { zValidator } from '@hono/zod-validator';
import { deliveryRetrySchema } from '@shared/schemas/deliveries';
import { Hono } from 'hono';
import { PLATFORM_MODULE_ID, type AuditedAction } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { requirePermissionSet } from '../http/permission-guard';
import { checkedBody, refuse } from '../http/refusal';
import { commitChange } from '../transactions';
import { deliveriesForReview, deliveryState, retryStatement } from './delivery-repository';

/**
 * The delivery review's actions as the Audit Log records them. A read of the
 * list is not recorded when granted, as it holds no personal data; a refused
 * read is, like every refusal (BEH-006).
 */
const REVIEW_ACTION = {
  list: { moduleId: PLATFORM_MODULE_ID, action: 'delivery.list' },
  retry: { moduleId: PLATFORM_MODULE_ID, action: 'delivery.retry' },
} satisfies Record<string, AuditedAction>;

/** Only the delivery reviewer sees stuck deliveries; OI-52 names who holds it. */
const requireReviewer = (action: AuditedAction) =>
  requirePermissionSet('delivery_reviewer', action, 'The delivery reviewer permission is required');

/**
 * The review of stuck deliveries (ADR-0013): each event and subscriber still
 * retrying or failed, with attempts and error code, never the payload.
 */
export const deliveryReviewRoutes = new Hono<AppEnv>()
  .get('/', requireReviewer(REVIEW_ACTION.list), async (c) =>
    c.json({ deliveries: await deliveriesForReview(c.env.DB) }),
  )
  .post(
    '/retry',
    requireReviewer(REVIEW_ACTION.retry),
    checkedBody(deliveryRetrySchema, REVIEW_ACTION.retry),
    zValidator('json', deliveryRetrySchema),
    async (c) => {
      const { eventId, subscriber } = c.req.valid('json');
      const state = await deliveryState(c.env.DB, { eventId, subscriber });
      if (state === undefined) {
        return refuse(c, REVIEW_ACTION.retry, {
          code: 'DELIVERY_NOT_FOUND',
          message: 'There is no such delivery',
          status: 404,
          target: eventId,
        });
      }
      if (state !== 'failed') {
        return refuse(c, REVIEW_ACTION.retry, {
          code: 'DELIVERY_NOT_FAILED',
          message: 'Only a failed delivery can be retried',
          status: 409,
          target: eventId,
        });
      }
      // A retry starts a fresh round of attempts, due at once; the Audit Log keeps the earlier round.
      await commitChange(c.env.DB, {
        changes: [retryStatement(c.env.DB, { eventId, subscriber }, c.var.now())],
        audit: c.var.audit,
        entry: { ...REVIEW_ACTION.retry, outcome: 'granted', targetReference: eventId },
      });
      return c.json({ ok: true as const });
    },
  );
