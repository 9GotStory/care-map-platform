import { reasonSchema } from '@shared/schemas/access';
import { villageCodeSchema } from '@shared/schemas/master-data';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { findAccount } from '../accounts/account-repository';
import type { AuditLog } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { RecordedRefusal, type Refusal } from '../http/refusal';
import type { BackendModuleManifest } from '../modules/manifest';
import { commitChange, type ExpectedRefusal, type ModuleChange } from '../transactions';
import {
  isGrantable,
  PROTECTED_FIELDS,
  type BoundedGrant,
  type ModulePermissions,
  type ProtectedField,
} from './authorization';

/**
 * Bounded grants (ADR-0009; #1 story 25; #115): what one user may do beyond their roles, within
 * one event of one Module. The workflow that gives them, such as Emergency Access, is the
 * Module's own; the central authorization service decides what they add.
 */

/** Everything that bounds a grant. The Module whose event it is comes from its manifest. */
export interface GrantBounds extends Omit<BoundedGrant, 'grantId' | 'permissions'> {
  userId: string;
  reason: string;
  /** From this instant, in epoch milliseconds, until just before `expiresAt`. */
  startsAt: number;
  expiresAt: number;
}

const notBlank = z.string().regex(/\S/);

/** An instant the database orders as text: none outside the years it writes with four digits. */
const instant = z.number().int().min(0).max(Date.parse('9999-12-31T23:59:59.999Z'));

/** Every bound is required; what is empty or malformed bounds nothing. */
const grantBoundsSchema = z.object({
  userId: notBlank,
  // Kept as the Module gave it: it is matched against the event as it is closed.
  eventReference: notBlank,
  villageCodes: z.array(villageCodeSchema).min(1),
  fields: z.array(z.enum(PROTECTED_FIELDS)).min(1),
  actions: z.array(z.string()).min(1),
  reason: reasonSchema,
  startsAt: instant,
  expiresAt: instant,
}) satisfies z.ZodType<GrantBounds>;

const INVALID_GRANT: Refusal = {
  code: 'INVALID_GRANT',
  message: 'A bounded grant names a user, an event, villages, fields, actions, a reason and a time',
  status: 400,
};

const EXPORT_NEVER_GRANTED: Refusal = {
  code: 'EXPORT_NEVER_GRANTED',
  message: 'A bounded grant never includes an export',
  status: 403,
};

const ACTION_NOT_GRANTABLE: Refusal = {
  code: 'ACTION_NOT_GRANTABLE',
  message: 'The Module opens no such action to bounded grants',
  status: 403,
};

const INVALID_EVENT: Refusal = {
  code: 'INVALID_EVENT',
  message: 'Name the event whose bounded grants end',
  status: 400,
};

const ACCOUNT_NOT_FOUND: Refusal = {
  code: 'ACCOUNT_NOT_FOUND',
  message: 'No such User Account',
  status: 404,
};

const EVENT_ENDED: ExpectedRefusal = {
  matches:
    /the grants of this event have ended|UNIQUE constraint failed: platform_bounded_grant_event_end\./,
  code: 'EVENT_ENDED',
  message: 'The event has closed, so its bounded grants have ended',
};

export interface GrantContext {
  db: D1Database;
  audit: AuditLog;
  /** The Module that gives grants for its own events, and the actions it declares. */
  moduleId: string;
  permissions: ModulePermissions;
  /** The User ID of whoever acts. */
  userId: string;
  now(): number;
  newId(): string;
}

/** One Module's bounded grants, for one request. */
export class BoundedGrants {
  constructor(private readonly context: GrantContext) {}

  /** Gives a grant, and records it in the same batch. */
  async give(asked: GrantBounds): Promise<{ grantId: string }> {
    const { db, audit, moduleId, permissions, userId, now, newId } = this.context;
    const parsed = grantBoundsSchema.safeParse(asked);
    if (!parsed.success) return this.refuse('bounded-grant.give', INVALID_GRANT);
    const bounds = parsed.data;
    if (
      bounds.actions.some((action) => !permissions.actions.includes(action)) ||
      bounds.expiresAt <= bounds.startsAt ||
      bounds.expiresAt <= now()
    ) {
      return this.refuse('bounded-grant.give', INVALID_GRANT);
    }
    if (bounds.actions.some((action) => permissions.exportActions?.includes(action))) {
      return this.refuse('bounded-grant.give', EXPORT_NEVER_GRANTED);
    }
    if (!bounds.actions.every((action) => isGrantable(permissions, action))) {
      return this.refuse('bounded-grant.give', ACTION_NOT_GRANTABLE);
    }
    if (!(await findAccount(db, bounds.userId)))
      return this.refuse('bounded-grant.give', ACCOUNT_NOT_FOUND);
    const grantId = newId();
    await commitChange(db, {
      changes: [
        db
          .prepare(
            `INSERT INTO platform_bounded_grant (grant_id, user_id, module_id, event_reference,
               village_codes, fields, actions, reason, starts_at, expires_at, given_at, given_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            grantId,
            bounds.userId,
            moduleId,
            bounds.eventReference,
            JSON.stringify(bounds.villageCodes),
            JSON.stringify(bounds.fields),
            JSON.stringify(bounds.actions),
            bounds.reason,
            new Date(bounds.startsAt).toISOString(),
            new Date(bounds.expiresAt).toISOString(),
            new Date(now()).toISOString(),
            userId,
          ),
      ],
      audit,
      entry: {
        moduleId,
        action: 'bounded-grant.give',
        outcome: 'granted',
        targetReference: grantId,
      },
      refusals: [EVENT_ENDED],
    });
    return { grantId };
  }

  /**
   * Ends every grant for an event as its Module closes it: the Module's own closing is saved
   * with it or not at all, so no grant outlives the event.
   */
  async endForEvent(eventReference: string, alongside: ModuleChange): Promise<void> {
    const { db, audit, moduleId, userId, now } = this.context;
    if (!notBlank.safeParse(eventReference).success) {
      return this.refuse('bounded-grant.end', INVALID_EVENT);
    }
    await commitChange(db, {
      alongside,
      changes: [
        db
          .prepare(
            `INSERT INTO platform_bounded_grant_event_end (module_id, event_reference, ended_at, ended_by)
             VALUES (?, ?, ?, ?)`,
          )
          .bind(moduleId, eventReference, new Date(now()).toISOString(), userId),
      ],
      audit,
      entry: {
        moduleId,
        action: 'bounded-grant.end',
        outcome: 'granted',
        targetReference: eventReference,
      },
      refusals: [EVENT_ENDED],
    });
  }

  /** Records the refusal under the Module that asked, then throws it (BEH-006). */
  private async refuse(action: string, refusal: Refusal): Promise<never> {
    const { audit, moduleId } = this.context;
    await audit.record({
      moduleId,
      action,
      outcome: 'refused',
      targetReference: refusal.target,
      reason: refusal.auditedAs ?? refusal.code,
    });
    throw new RecordedRefusal(refusal);
  }

  /** The grants in force that the user acting holds in this Module. */
  async inForce(): Promise<BoundedGrant[]> {
    const { db, moduleId, permissions, userId, now } = this.context;
    const at = new Date(now()).toISOString();
    const { results } = await db
      .prepare(
        `SELECT g.grant_id AS grantId, g.event_reference AS eventReference,
                g.village_codes AS villageCodes, g.fields, g.actions
           FROM platform_bounded_grant g
          WHERE g.user_id = ? AND g.module_id = ? AND g.starts_at <= ? AND g.expires_at > ?
            AND NOT EXISTS (SELECT 1 FROM platform_bounded_grant_event_end e
                             WHERE e.module_id = g.module_id AND e.event_reference = g.event_reference)
          ORDER BY g.given_at, g.grant_id`,
      )
      .bind(userId, moduleId, at, at)
      .all<Record<'grantId' | 'eventReference' | 'villageCodes' | 'fields' | 'actions', string>>();
    return results.map((row) => ({
      grantId: row.grantId,
      permissions,
      eventReference: row.eventReference,
      villageCodes: JSON.parse(row.villageCodes) as string[],
      fields: JSON.parse(row.fields) as ProtectedField[],
      actions: JSON.parse(row.actions) as string[],
    }));
  }
}

/** Gives a Module's routes its bounded grants, and its checks those the user holds. */
export const provideBoundedGrants = ({ moduleId, permissions }: BackendModuleManifest) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const boundedGrants = new BoundedGrants({
      db: c.env.DB,
      audit: c.var.audit,
      moduleId,
      permissions,
      userId: c.var.account.userId,
      now: () => c.var.now(),
      newId: () => c.var.newId(),
    });
    c.set('boundedGrants', boundedGrants);
    // Read afresh on every request, as the account is (BEH-005).
    c.set('account', { ...c.var.account, boundedGrants: await boundedGrants.inForce() });
    await next();
  });
