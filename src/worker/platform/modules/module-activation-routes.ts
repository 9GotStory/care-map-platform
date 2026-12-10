import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { moduleStatusChangeSchema, type ModuleActivationStatus } from '@shared/schemas/modules';
import { PLATFORM_MODULE_ID, type AuditedAction } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { checkedBody, refuse } from '../http/refusal';
import { createMiddleware } from 'hono/factory';
import { commitChange, type ExpectedRefusal } from '../transactions';
import type { BackendModuleManifest } from './manifest';
import { recordStatusChangeStatement, statusHistory } from './module-status';

/** The actions module activation records in the Audit Log. */
const ACTION = {
  list: { moduleId: PLATFORM_MODULE_ID, action: 'module.list' },
  changeStatus: { moduleId: PLATFORM_MODULE_ID, action: 'module.status.change' },
} satisfies Record<string, AuditedAction>;

/** Another change from the same status landed first; this one is not applied. */
const STATUS_CHANGED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: platform_module_status_change/,
  code: 'STATUS_CHANGED',
  message: 'The status changed while this change was being made; check it and try again',
};

/** The changes the lifecycle allows from each status (ADR-0015). */
const NEXT: Record<ModuleActivationStatus, readonly ModuleActivationStatus[]> = {
  not_activated: ['activated'],
  activated: ['suspended'],
  suspended: ['activated'],
  retired: [],
};

/**
 * Only the module activation approver sees and changes statuses. Checked before
 * the request is read, so every refusal is recorded, malformed or not.
 */
const requireApprover = (action: AuditedAction) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!c.var.account.permissionSets.includes('module_activation_approver')) {
      return refuse(c, action, {
        code: 'FORBIDDEN',
        message: 'The module activation approver permission is required',
        status: 403,
      });
    }
    await next();
    return undefined;
  });

/** The audited platform operation that changes a Module Activation Status (ADR-0015). */
export function moduleActivationRoutes(modules: readonly BackendModuleManifest[]) {
  const registered = new Map(modules.map((manifest) => [manifest.moduleId, manifest]));

  /** Only a registered Module's ID is ever recorded as the target. */
  const requireRegistered = createMiddleware<AppEnv>(async (c, next) => {
    if (!registered.has(c.req.param('moduleId') ?? '')) {
      return refuse(c, ACTION.changeStatus, {
        code: 'MODULE_NOT_FOUND',
        message: 'No Module with this ID is registered',
        status: 404,
      });
    }
    await next();
    return undefined;
  });

  return new Hono<AppEnv>()
    .get('/', requireApprover(ACTION.list), async (c) => {
      const views = await Promise.all(
        modules.map(async (manifest) => {
          const history = await statusHistory(c.env.DB, manifest.moduleId);
          return {
            moduleId: manifest.moduleId,
            displayName: manifest.displayName,
            status: history.at(-1)?.toStatus ?? ('not_activated' as const),
            processingDeclarationVersion: manifest.processingDeclaration.version,
            // The sequence only orders the history; the screen reads it in order.
            history: history.map((entry) => ({
              fromStatus: entry.fromStatus,
              toStatus: entry.toStatus,
              processingDeclarationVersion: entry.processingDeclarationVersion,
              reviewReferences: entry.reviewReferences,
              reason: entry.reason,
              approvedBy: entry.approvedBy,
              changedAt: entry.changedAt,
            })),
          };
        }),
      );
      return c.json({ modules: views });
    })
    .post(
      '/:moduleId',
      requireApprover(ACTION.changeStatus),
      requireRegistered,
      checkedBody(moduleStatusChangeSchema, ACTION.changeStatus, (c) => c.req.param('moduleId')),
      zValidator('json', moduleStatusChangeSchema),
      async (c) => {
        const moduleId = c.req.param('moduleId');
        const change = c.req.valid('json');
        const declared = registered.get(moduleId)?.processingDeclaration.version;
        if (change.processingDeclarationVersion !== declared) {
          return refuse(c, ACTION.changeStatus, {
            code: 'DECLARATION_VERSION_MISMATCH',
            message: `The Module declares Processing Declaration version ${declared}`,
            status: 409,
            target: moduleId,
          });
        }
        const history = await statusHistory(c.env.DB, moduleId);
        const latest = history.at(-1);
        const from = latest?.toStatus ?? 'not_activated';
        if (change.status === 'retired') {
          // Fails closed until pending data, deliveries, Lifecycle Commands and
          // Retention Holds can be checked (#25, BEH-010).
          return refuse(c, ACTION.changeStatus, {
            code: 'RETIREMENT_NOT_AVAILABLE',
            message: 'Retirement cannot yet be checked as safe, so it is refused',
            status: 409,
            target: moduleId,
          });
        }
        if (!NEXT[from].includes(change.status)) {
          return refuse(c, ACTION.changeStatus, {
            code: 'TRANSITION_NOT_ALLOWED',
            message: `A Module that is ${from} cannot become ${change.status}`,
            status: 409,
            target: moduleId,
          });
        }
        await commitChange(c.env.DB, {
          changes: [
            recordStatusChangeStatement(c.env.DB, {
              moduleId,
              sequence: (latest?.sequence ?? 0) + 1,
              fromStatus: from,
              change,
              approvedBy: c.var.account.userId,
              changedAt: new Date(c.var.now()).toISOString(),
            }),
          ],
          audit: c.var.audit,
          refusals: [STATUS_CHANGED],
          entry: {
            ...ACTION.changeStatus,
            outcome: 'granted',
            targetReference: moduleId,
            reason: change.reason,
          },
        });
        return c.json({ moduleId, status: change.status });
      },
    );
}
