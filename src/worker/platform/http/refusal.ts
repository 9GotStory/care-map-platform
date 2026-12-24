import type { ErrorCode } from '@shared/schemas/error-code';
import type { Context } from 'hono';
import type { JSONValue } from 'hono/utils/types';
import { createMiddleware } from 'hono/factory';
import type { z } from 'zod';
import type { AuditedAction } from '../audit/audit-log';
import { errorBody, type AppEnv } from './app-env';

type RefusalStatus = 400 | 403 | 404 | 409 | 422;

export interface Refusal {
  code: ErrorCode;
  message: string;
  status: RefusalStatus;
  /** A well-formed reference only; whatever the caller typed never reaches the Audit Log. */
  target?: string;
  /** What the caller needs to put it right, answered with the refusal and never audited. */
  details?: JSONValue;
  /**
   * What the Audit Log holds in place of the code, when the code would tell a reader of the log
   * something of the target's health (BEH-050).
   */
  auditedAs?: string;
}

/** A refusal by a service a Module called; it was recorded before this was thrown. */
export class RecordedRefusal extends Error {
  readonly code: ErrorCode;
  readonly status: Refusal['status'];

  constructor({ code, message, status }: Refusal) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Every refused request is recorded with its code as the reason (BEH-006), then answered. */
export async function refuse(c: Context<AppEnv>, action: AuditedAction, refusal: Refusal) {
  await c.var.audit.record({
    ...action,
    outcome: 'refused',
    targetReference: refusal.target,
    reason: refusal.auditedAs ?? refusal.code,
  });
  return c.json(errorBody(refusal.code, refusal.message, refusal.details), refusal.status);
}

const JSON_CONTENT_TYPE = /^application\/([a-z-.]+\+)?json(;|$)/i;

/**
 * Reads and checks the body before the typed validator does, so that a body that
 * is not JSON, or does not fit the schema, is refused and recorded like any other
 * refusal. The validator that follows only gives the handler its typed input.
 */
export const checkedBody = (
  schema: z.ZodType,
  action: AuditedAction,
  targetOf: (c: Context<AppEnv>) => string | undefined = () => undefined,
) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const isJson = JSON_CONTENT_TYPE.test(c.req.header('content-type') ?? '');
    const body: unknown = isJson ? await c.req.json().catch(() => undefined) : undefined;
    if (!schema.safeParse(body).success) {
      return refuse(c, action, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request',
        status: 400,
        target: targetOf(c),
      });
    }
    await next();
    return undefined;
  });

/**
 * Checks the query string before the typed validator does, so that a query that
 * does not fit the schema is refused and recorded like any other refusal.
 */
export const checkedQuery = (schema: z.ZodType, action: AuditedAction) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!schema.safeParse(c.req.query()).success) {
      return refuse(c, action, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request',
        status: 400,
      });
    }
    await next();
    return undefined;
  });
