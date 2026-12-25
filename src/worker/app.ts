import { zValidator } from '@hono/zod-validator';
import type { LoadFailureDetails, NotApprovedDetails } from '@shared/schemas/api-error';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { registryServiceUnits } from './account-service-units';
import { geographicScopeCheck } from './geographic-scope-check';
import { accountRoutes } from './platform/accounts/account-routes';
import { findAccountByIdentity, noteSignIn } from './platform/accounts/account-repository';
import { rememberPendingSignIn } from './platform/accounts/pending-sign-in';
import { signInReference } from './platform/accounts/sign-in-reference';
import {
  AuditLog,
  AuditUnavailableError,
  d1AuditSink,
  PLATFORM_MODULE_ID,
  type AuditedAction,
  type AuditSink,
} from './platform/audit/audit-log';
import { auditSearchSchema, PAGE_SIZE } from '@shared/schemas/audit-search';
import type { ModuleId } from '@shared/schemas/modules';
import { searchAuditLog } from './platform/audit/audit-search';
import {
  accessAuthenticationAdapter,
  fetchAccessKeys,
  type AccessKeySource,
} from './platform/authentication/access-adapter';
import { testAuthenticationAdapter } from './platform/authentication/test-adapter';
import type { AuthenticationAdapter } from './platform/authentication/verified-identity';
import { provideBoundedGrants } from './platform/authorization/bounded-grants';
import { errorBody, type AppEnv } from './platform/http/app-env';
import { requirePermissionSet } from './platform/http/permission-guard';
import { checkedBody, RecordedRefusal } from './platform/http/refusal';
import { bypassesAccessPolicy, failsCsrfCheck } from './platform/http/request-guards';
import { ChangeNotSavedError, ChangeRefusedError } from './platform/transactions';
import { readConfiguration, type PlatformConfiguration } from './platform/configuration';
import {
  CONFIGURATION_ERROR,
  writeConfigurationProblem,
  writeOperationalLog,
} from './platform/operational-log';
import { PersonHoldings } from './platform/lifecycle/person-holdings';
import { DeclaredEvents, EventRefusedError } from './platform/outbox/event-declaration';
import { Outbox } from './platform/outbox/outbox';
import { Handles } from './platform/handles/handles';
import { deliveryReviewRoutes } from './platform/outbox/delivery-review-routes';
import { checkDatabaseHealth } from './repositories/database-health';
import { MODULES } from './modules';
import { validateManifests, type BackendModuleManifest } from './platform/modules/manifest';
import { requireActivated } from './platform/modules/activation-gate';
import { collectOpenEvents } from './platform/modules/open-events';
import { provideContracts } from './platform/modules/public-contract';
import { moduleActivationRoutes } from './platform/modules/module-activation-routes';
import { currentStandings, type ModuleStatusSource } from './platform/modules/module-status';
import { d1ModuleStatusSource } from './platform/modules/module-status-repository';

export type { AppEnv };

export interface AppDependencies {
  /** Where the Access adapter gets its signing keys; Cloudflare Access by default. */
  accessKeys?: AccessKeySource;
  now?: () => number;
  /** Where audit entries are written; tests replace it to make the Audit Log unavailable. */
  auditSink?: AuditSink;
  newId?: () => string;
  /** The registered Modules; the test composition root adds the example Module (OI-40). */
  modules?: readonly BackendModuleManifest[];
  /** Where Module Activation Statuses are read; tests replace it to make a status unknown. */
  moduleStatuses?: ModuleStatusSource;
}

/**
 * Whatever the Worker answers is data: a browser that opens it may load, send and frame nothing
 * (BEH-055). The pages have their own policy, in public/_headers (ADR-0031).
 */
const WORKER_HEADERS: Parameters<typeof secureHeaders>[0] = {
  contentSecurityPolicy: {
    defaultSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
  },
  referrerPolicy: 'no-referrer',
};

function adapterFor(
  configuration: PlatformConfiguration,
  dependencies: Required<AppDependencies>,
): AuthenticationAdapter {
  const { auth } = configuration;
  if (auth.mode === 'test')
    return testAuthenticationAdapter(auth.defaultIdentity, dependencies.now);
  return accessAuthenticationAdapter({
    teamDomain: auth.teamDomain,
    audience: auth.audience,
    keys: dependencies.accessKeys,
    now: dependencies.now,
  });
}

/** The first step of every /api request: its one correlation ID, sent with whatever is answered. */
const correlated = (dependencies: Required<AppDependencies>) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const correlationId = dependencies.newId();
    c.set('correlationId', correlationId);
    c.header('X-Correlation-Id', correlationId);
    await next();
  });

/** Every /api request: access-policy and CSRF guards, configuration, authentication, then the User Account, checked afresh each time. */
const signedIn = (dependencies: Required<AppDependencies>) => {
  const scopeProblemOf = geographicScopeCheck();
  return createMiddleware<AppEnv>(async (c, next) => {
    const url = new URL(c.req.url);
    if (bypassesAccessPolicy(url)) {
      return c.json(errorBody('ACCESS_BYPASS', 'Use the district address of Care Map'), 403);
    }
    if (failsCsrfCheck(c.req.raw, url)) {
      return c.json(errorBody('CSRF_REJECTED', 'The request did not come from Care Map'), 403);
    }
    const misconfigured = (problem: string) => {
      writeConfigurationProblem(problem, c.var.correlationId);
      return c.json(errorBody(CONFIGURATION_ERROR, 'Care Map is not configured correctly'), 503);
    };
    const read = readConfiguration(c.env as unknown as Record<string, unknown>);
    if ('problem' in read) return misconfigured(read.problem);
    const { configuration } = read;
    c.set('configuration', configuration);
    const scopeProblem = await scopeProblemOf(c.env.DB, configuration.geographicScope);
    if (scopeProblem !== undefined) return misconfigured(scopeProblem);

    const result = await adapterFor(configuration, dependencies).authenticate(c.req.raw);
    if ('failure' in result) {
      return result.failure === 'session-expired'
        ? c.json(errorBody('SESSION_EXPIRED', 'The sign-in has expired'), 401)
        : c.json(errorBody('UNAUTHENTICATED', 'Sign-in is required'), 401);
    }
    const { identity } = result;
    const account = await findAccountByIdentity(c.env.DB, identity);
    if (!account || account.status !== 'approved') {
      const reference = await signInReference(identity);
      if (!account) {
        // Kept so a System Administrator can bind it by the reference. If this
        // fails, the person still sees the page and binding works after a retry.
        await rememberPendingSignIn(c.env.DB, identity, reference, dependencies.now()).catch(
          () => undefined,
        );
      }
      const details: NotApprovedDetails = {
        signInReference: reference,
        syntheticDataLabel: configuration.syntheticDataLabel,
        districtHealthOffice: configuration.districtHealthOffice,
      };
      return c.json(
        errorBody('NOT_APPROVED', 'This sign-in has no approved User Account', details),
        403,
      );
    }
    await noteSignIn(c.env.DB, account, identity);
    c.set('account', account);
    c.set('now', dependencies.now);
    c.set('newId', dependencies.newId);
    c.set(
      'moduleNames',
      new Map(dependencies.modules.map(({ moduleId, displayName }) => [moduleId, displayName])),
    );
    c.set('personHoldings', new PersonHoldings(dependencies.modules));
    c.set(
      'audit',
      new AuditLog({
        db: c.env.DB,
        sink: dependencies.auditSink,
        actor: { type: 'user', userId: account.userId },
        authorizationContext: {
          roles: account.roles,
          permissionSets: account.permissionSets,
        },
        correlationId: c.var.correlationId,
        now: dependencies.now,
        newId: dependencies.newId,
      }),
    );
    const session = [
      account.userId,
      identity.issuer,
      identity.subject,
      // Without a session from the provider, nothing outlives the request.
      identity.sessionId ?? dependencies.newId(),
    ].join('\n');
    c.set('handles', new Handles(configuration.handleSecret, session));
    await next();
  });
};

const AUDIT_SEARCH: AuditedAction = { moduleId: PLATFORM_MODULE_ID, action: 'audit.search' };

const requireAuditViewer = requirePermissionSet(
  'audit_viewer',
  AUDIT_SEARCH,
  'The Audit Viewer permission is required',
);

export function createApp(overrides: AppDependencies = {}) {
  const dependencies: Required<AppDependencies> = {
    accessKeys: fetchAccessKeys,
    now: () => Date.now(),
    auditSink: d1AuditSink,
    newId: () => crypto.randomUUID(),
    modules: MODULES,
    moduleStatuses: d1ModuleStatusSource,
    ...overrides,
  };
  validateManifests(dependencies.modules);
  const baseApp = new Hono<AppEnv>();

  baseApp.use('*', secureHeaders(WORKER_HEADERS));
  baseApp.use('/api/*', correlated(dependencies));
  baseApp.use('/api/*', signedIn(dependencies));

  baseApp.onError((err, c) => {
    if (err instanceof AuditUnavailableError) {
      // Fail closed (BEH-047): nothing was saved or shown.
      return c.json(
        errorBody('AUDIT_UNAVAILABLE', 'The Audit Log is unavailable; nothing was saved or shown'),
        503,
      );
    }
    if (err instanceof RecordedRefusal) {
      return c.json(errorBody(err.code, err.message), err.status);
    }
    if (err instanceof ChangeRefusedError) {
      return c.json(errorBody(err.code, err.message), err.status);
    }
    if (err instanceof EventRefusedError) {
      // A Module's own mistake, not the user's: the log says which Module and which event type,
      // the answer only which rule.
      writeOperationalLog({
        level: 'error',
        code: err.code,
        message: err.message,
        correlationId: c.var.correlationId,
      });
      return c.json(errorBody(err.code, 'A Domain Event was refused; nothing was saved'), 500);
    }
    if (err instanceof ChangeNotSavedError) {
      return c.json(errorBody('SAVE_FAILED', 'Nothing was saved'), 503);
    }
    if (err instanceof HTTPException) {
      return c.json(
        errorBody(
          err.status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR',
          err.message || 'Request failed',
        ),
        err.status,
      );
    }
    // The shell that could not load still says which office to contact (DEC-020).
    const { configuration } = c.var as Partial<AppEnv['Variables']>;
    const details: LoadFailureDetails | undefined = configuration && {
      districtHealthOffice: configuration.districtHealthOffice,
    };
    return c.json(errorBody('INTERNAL_SERVER_ERROR', 'An unexpected error occurred', details), 500);
  });

  /** Only an Activated Module contributes to the shell; an unknown status counts as not. */
  async function activatedModuleIds(db: D1Database): Promise<ModuleId[]> {
    const standings = await currentStandings(dependencies.moduleStatuses, db, dependencies.modules);
    return [...standings].filter(([, standing]) => standing === 'activated').map(([id]) => id);
  }

  const apiRoutes = new Hono<AppEnv>()
    .get('/health', async (c) => {
      const databaseOk = await checkDatabaseHealth(c.env.DB);
      if (!databaseOk) {
        return c.json(errorBody('DATABASE_UNAVAILABLE', 'Database health check failed'), 503);
      }
      return c.json({
        status: 'ok' as const,
        environment: c.env.APP_ENV,
        database: 'connected' as const,
      });
    })
    .get('/me', async (c) => {
      const activatedModules = await activatedModuleIds(c.env.DB);
      return c.json({
        user: { userId: c.var.account.userId, displayName: c.var.account.displayName },
        roles: c.var.account.roles,
        permissionSets: c.var.account.permissionSets,
        syntheticDataLabel: c.var.configuration.syntheticDataLabel,
        districtHealthOffice: c.var.configuration.districtHealthOffice,
        activatedModules,
      });
    })
    .get('/open-events', async (c) => {
      const activated = await activatedModuleIds(c.env.DB);
      return c.json(
        await collectOpenEvents(
          dependencies.modules.filter((manifest) => activated.includes(manifest.moduleId)),
          c.var.account,
          {
            db: c.env.DB,
            audit: c.var.audit,
            now: c.var.now,
            registered: dependencies.modules,
          },
        ),
      );
    })
    .post(
      '/audit/search',
      requireAuditViewer,
      checkedBody(auditSearchSchema, AUDIT_SEARCH),
      zValidator('json', auditSearchSchema),
      async (c) => {
        const search = c.req.valid('json');
        const result = await searchAuditLog(c.env.DB, search);
        // The viewer's own read is recorded before anything is returned (BEH-049).
        await c.var.audit.record({
          ...AUDIT_SEARCH,
          outcome: 'granted',
          details: {
            list: 'audit-log',
            filters: { ...search.filters, page: search.page },
            resultCount: result.entries.length,
          },
        });
        return c.json({ ...result, page: search.page, pageSize: PAGE_SIZE });
      },
    )
    .route(
      '/accounts',
      accountRoutes(registryServiceUnits(dependencies.modules, dependencies.moduleStatuses)),
    )
    .route('/module-activation', moduleActivationRoutes(dependencies.modules))
    .route('/deliveries', deliveryReviewRoutes);

  const declaredEvents = new DeclaredEvents(dependencies.modules);
  /** One Module's outbox for one request: it takes the events that Module declared, and no other's. */
  const outboxOf = (db: D1Database, raisedBy: ModuleId) =>
    new Outbox({ db, now: dependencies.now, newId: dependencies.newId, declaredEvents, raisedBy });
  for (const manifest of dependencies.modules) {
    if (!manifest.routes) continue;
    const gated = new Hono<AppEnv>()
      .use('*', requireActivated(manifest, dependencies.moduleStatuses))
      .use('*', async (c, next) => {
        c.set('outbox', outboxOf(c.env.DB, manifest.moduleId));
        await next();
      })
      .use('*', provideContracts(manifest, dependencies.modules, outboxOf))
      .use('*', provideBoundedGrants(manifest))
      .route('/', manifest.routes);
    apiRoutes.route(`/modules/${manifest.moduleId}`, gated);
  }
  const app = baseApp.route('/api', apiRoutes);

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json(errorBody('NOT_FOUND', `Route ${c.req.method} ${c.req.path} not found`), 404);
    }
    return c.text('Not Found', 404);
  });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
/** A Module's routes are mounted at run time, so the client types each Module's own routes. */
export type { BoundaryRoutes } from './modules/registry/master-data/boundary-routes';
export type { MasterDataRoutes } from './modules/registry/master-data/master-data-routes';
export type { DwellingRoutes } from './modules/registry/people/dwelling-routes';
export type { PersonRoutes } from './modules/registry/people/person-routes';
export type { RegistrationOptionsRoutes } from './modules/registry/people/registration-options-routes';
export type { EvacuationStatusRoutes } from './modules/flood/evacuation-status/status-routes';
export type { FloodEnrollmentRoutes } from './modules/flood/enrollment/enrollment-routes';
export type { FloodEventListRoutes } from './modules/flood/event-list/event-list-routes';
export type { FloodEventChangeRoutes } from './modules/flood/events/change-routes';
export type { FloodEventRoutes } from './modules/flood/events/event-routes';
export type { PriorityOverrideRoutes } from './modules/flood/priority/override-routes';
export type { Pm25EpisodeRoutes } from './modules/pm25/episodes/episode-routes';
export type { FollowUpRoutes } from './modules/pm25/follow-up/follow-up-routes';
export type { CorrectionRoutes } from './modules/pm25/follow-up/correction-routes';
export type { FollowUpOptionsRoutes, RecordRoutes } from './modules/pm25/follow-up/record-routes';
export type { ReferralOutcomeRoutes } from './modules/pm25/follow-up/referral-outcome-routes';
export type { ProtectionRoutes } from './modules/pm25/protection/protection-routes';
export type { EquipmentRoutes } from './modules/pm25/equipment/equipment-routes';
export type { MonitoringRoutes } from './modules/pm25/enrollment/monitoring-routes';
export type { ReadingHistoryRoutes } from './modules/pm25/watch/history-routes';
export type { WatchRoutes } from './modules/pm25/watch/watch-routes';
export type { UnitTransferRoutes } from './modules/registry/transfers/unit-transfer-routes';
export type { WorkQueueRoutes } from './modules/registry/work-queues/work-queue-routes';
export const app = createApp();
