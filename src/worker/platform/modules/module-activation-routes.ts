import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  ALLOWED_TRANSITIONS,
  moduleStatusChangeSchema,
  statusAfter,
} from '@shared/schemas/modules';
import { PLATFORM_MODULE_ID, type AuditedAction } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { requirePermissionSet } from '../http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../http/refusal';
import { createMiddleware } from 'hono/factory';
import { commitChange, type ExpectedRefusal } from '../transactions';
import type { BackendModuleManifest } from './manifest';
import { anythingLeft, leftInModule } from './retirement';
import {
  recordStatusChangeStatement,
  REFUSED_MEANWHILE,
  statusHistory,
} from './module-status-repository';

/** The actions module activation records in the Audit Log. */
const ACTION = {
  list: { moduleId: PLATFORM_MODULE_ID, action: 'module.list' },
  changeStatus: { moduleId: PLATFORM_MODULE_ID, action: 'module.status.change' },
} satisfies Record<string, AuditedAction>;

const MODULE_NOT_FOUND: Refusal = {
  code: 'MODULE_NOT_FOUND',
  message: 'No Module with this ID is registered',
  status: 404,
};

/** Nothing is orphaned: a Module that holds data or has duties pending is not Retired (BEH-010). */
const RETIREMENT_NOT_AVAILABLE = {
  code: 'RETIREMENT_NOT_AVAILABLE',
  message: 'The Module still holds data or has duties pending, so it cannot be Retired',
};

/** Another change from the same status landed first; this one is not applied. */
const STATUS_CHANGED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: platform_module_status_change/,
  code: 'STATUS_CHANGED',
  message: 'The status changed while this change was being made; check it and try again',
};

/** Only the module activation approver sees and changes statuses. */
const requireApprover = (action: AuditedAction) =>
  requirePermissionSet(
    'module_activation_approver',
    action,
    'The module activation approver permission is required',
  );

/** The audited platform operation that changes a Module Activation Status (ADR-0015). */
export function moduleActivationRoutes(modules: readonly BackendModuleManifest[]) {
  const registered = new Map(modules.map((manifest) => [manifest.moduleId, manifest]));

  /** Only a registered Module's ID is ever recorded as the target. */
  const requireRegistered = createMiddleware<AppEnv>(async (c, next) => {
    if (!registered.has(c.req.param('moduleId') ?? '')) {
      return refuse(c, ACTION.changeStatus, MODULE_NOT_FOUND);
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
            status: statusAfter(history),
            processingDeclaration: manifest.processingDeclaration,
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
        const manifest = registered.get(moduleId);
        if (!manifest) return refuse(c, ACTION.changeStatus, MODULE_NOT_FOUND);
        const declared = manifest.processingDeclaration.version;
        if (change.processingDeclarationVersion !== declared) {
          return refuse(c, ACTION.changeStatus, {
            code: 'DECLARATION_VERSION_MISMATCH',
            message: `The Module declares Processing Declaration version ${declared}`,
            status: 409,
            target: moduleId,
          });
        }
        const history = await statusHistory(c.env.DB, moduleId);
        const from = statusAfter(history);
        if (!ALLOWED_TRANSITIONS[from].includes(change.status)) {
          return refuse(c, ACTION.changeStatus, {
            code: 'TRANSITION_NOT_ALLOWED',
            message: `A Module that is ${from} cannot become ${change.status}`,
            status: 409,
            target: moduleId,
          });
        }
        if (change.status === 'retired') {
          const pending = await leftInModule(c.env.DB, manifest, modules);
          if (pending.length > 0) {
            return refuse(c, ACTION.changeStatus, {
              ...RETIREMENT_NOT_AVAILABLE,
              status: 409,
              target: moduleId,
              details: { pending },
            });
          }
        }
        await commitChange(c.env.DB, {
          changes: [
            recordStatusChangeStatement(c.env.DB, {
              moduleId,
              sequence: history.length + 1,
              fromStatus: from,
              change,
              approvedBy: c.var.account.userId,
              changedAt: new Date(c.var.now()).toISOString(),
              unless: change.status === 'retired' ? anythingLeft(manifest, modules) : undefined,
            }),
          ],
          audit: c.var.audit,
          refusals: [STATUS_CHANGED, { matches: REFUSED_MEANWHILE, ...RETIREMENT_NOT_AVAILABLE }],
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
