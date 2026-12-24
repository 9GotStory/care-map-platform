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
import { checkedBody, refuse } from '../http/refusal';
import { commitChange, type ExpectedRefusal } from '../transactions';
import type { BackendModuleManifest } from './manifest';
import { standingOf, type ModuleStanding } from './module-status';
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

/** Nothing is orphaned: a Module that holds data or has duties pending is not Retired (BEH-010). */
const RETIREMENT_NOT_AVAILABLE = {
  code: 'RETIREMENT_NOT_AVAILABLE',
  message: 'The Module still holds data or has duties pending, so it cannot be Retired',
} as const;

/** Something came to be left in the Module while its Retirement was being saved. */
const LEFT_MEANWHILE: ExpectedRefusal = {
  matches: REFUSED_MEANWHILE,
  ...RETIREMENT_NOT_AVAILABLE,
};

/** A Module is not switched off while people work in an event of its own: that is closed first (BEH-009). */
const EVENT_OPEN: ExpectedRefusal = {
  matches: REFUSED_MEANWHILE,
  code: 'MODULE_HAS_OPEN_EVENT',
  message: 'The Module has an event open, so it cannot be Suspended',
};

/** Another change from the same status landed first; this one is not applied. */
const STATUS_CHANGED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: platform_module_status_change/,
  code: 'STATUS_CHANGED',
  message: 'The status changed while this change was being made; check it and try again',
};

/** Only the module activation approver sees and changes statuses. */
/** The standing a Module's status history gives it while it declares this version (ADR-0040). */
function standingAfter(
  history: Awaited<ReturnType<typeof statusHistory>>,
  declaredVersion: string,
): ModuleStanding {
  const latest = history.at(-1);
  return standingOf(
    latest && {
      status: latest.toStatus,
      processingDeclarationVersion: latest.processingDeclarationVersion,
    },
    declaredVersion,
  );
}

const requireApprover = (action: AuditedAction) =>
  requirePermissionSet(
    'module_activation_approver',
    action,
    'The module activation approver permission is required',
  );

/** The audited platform operation that changes a Module Activation Status (ADR-0015). */
export function moduleActivationRoutes(modules: readonly BackendModuleManifest[]) {
  /** By the ID an address names, which is any string until a registered Module has it. */
  const registered = new Map<string, BackendModuleManifest>(
    modules.map((manifest) => [manifest.moduleId, manifest]),
  );

  /** Only a registered Module's ID is ever recorded as the target. */
  const registeredId = (moduleId: string | undefined) =>
    moduleId !== undefined && registered.has(moduleId) ? moduleId : undefined;

  return new Hono<AppEnv>()
    .get('/', requireApprover(ACTION.list), async (c) => {
      const views = await Promise.all(
        modules.map(async (manifest) => {
          const history = await statusHistory(c.env.DB, manifest.moduleId);
          const latest = history.at(-1);
          const standing = standingAfter(history, manifest.processingDeclaration.version);
          return {
            moduleId: manifest.moduleId,
            displayName: manifest.displayName,
            status: statusAfter(history),
            processingDeclaration: manifest.processingDeclaration,
            // Activated under another version than the one declared above (ADR-0040).
            awaitingReapproval: standing === 'awaiting_reapproval',
            /** The version the Module is Activated under: the one last approved. */
            approvedVersion:
              latest?.toStatus === 'activated' ? latest.processingDeclarationVersion : null,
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
      checkedBody(moduleStatusChangeSchema, ACTION.changeStatus, (c) =>
        registeredId(c.req.param('moduleId')),
      ),
      zValidator('json', moduleStatusChangeSchema),
      async (c) => {
        const change = c.req.valid('json');
        const manifest = registered.get(c.req.param('moduleId'));
        if (!manifest) {
          return refuse(c, ACTION.changeStatus, {
            code: 'MODULE_NOT_FOUND',
            message: 'No Module with this ID is registered',
            status: 404,
          });
        }
        const { moduleId } = manifest;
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
        // Activated to Activated only approves a version nobody has approved yet (ADR-0040).
        if (change.status === 'activated' && standingAfter(history, declared) === 'activated') {
          return refuse(c, ACTION.changeStatus, {
            code: 'TRANSITION_NOT_ALLOWED',
            message: `The Module is already Activated under Processing Declaration version ${declared}`,
            status: 409,
            target: moduleId,
          });
        }
        const retiring = change.status === 'retired';
        if (retiring) {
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
        // Decided by the database as it saves, so whatever came meanwhile is seen too.
        const barrier = retiring
          ? { unless: anythingLeft(manifest, modules), refusal: LEFT_MEANWHILE }
          : change.status === 'suspended' && manifest.hasOpenEvent
            ? { unless: manifest.hasOpenEvent, refusal: EVENT_OPEN }
            : undefined;
        await commitChange(c.env.DB, {
          changes: [
            recordStatusChangeStatement(c.env.DB, {
              moduleId,
              sequence: history.length + 1,
              fromStatus: from,
              change,
              approvedBy: c.var.account.userId,
              changedAt: new Date(c.var.now()).toISOString(),
              unless: barrier?.unless,
            }),
          ],
          audit: c.var.audit,
          refusals: barrier ? [STATUS_CHANGED, barrier.refusal] : [STATUS_CHANGED],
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
