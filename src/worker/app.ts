import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { accountRoutes } from './platform/accounts/account-routes';
import { findAccountByIdentity, noteSignIn } from './platform/accounts/account-repository';
import { rememberPendingSignIn } from './platform/accounts/pending-sign-in';
import { signInReference } from './platform/accounts/sign-in-reference';
import {
  AuditLog,
  AuditUnavailableError,
  d1AuditSink,
  type AuditSink,
} from './platform/audit/audit-log';
import { auditSearchSchema, PAGE_SIZE } from '@shared/schemas/audit-search';
import { searchAuditLog } from './platform/audit/audit-search';
import {
  accessAuthenticationAdapter,
  fetchAccessKeys,
  type AccessKeySource,
} from './platform/authentication/access-adapter';
import { testAuthenticationAdapter } from './platform/authentication/test-adapter';
import type { AuthenticationAdapter } from './platform/authentication/verified-identity';
import { errorBody, type AppEnv } from './platform/http/app-env';
import { bypassesAccessPolicy, failsCsrfCheck } from './platform/http/request-guards';
import { ChangeNotSavedError } from './platform/transactions';
import { readConfiguration, type PlatformConfiguration } from './platform/configuration';
import { checkDatabaseHealth } from './repositories/database-health';

export type { AppEnv };

export interface AppDependencies {
  /** Where the Access adapter gets its signing keys; Cloudflare Access by default. */
  accessKeys?: AccessKeySource;
  now?: () => number;
  /** Where audit entries are written; tests replace it to make the Audit Log unavailable. */
  auditSink?: AuditSink;
  newId?: () => string;
  /** Test-only: adds routes that stand in for a module (the example Module of OI-40 comes later). */
  extendApi?: (api: Hono<AppEnv>) => void;
}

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

/** Every /api request: access-policy and CSRF guards, configuration, authentication, then the User Account, checked afresh each time. */
const signedIn = (dependencies: Required<AppDependencies>) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const url = new URL(c.req.url);
    if (bypassesAccessPolicy(url)) {
      return c.json(errorBody('ACCESS_BYPASS', 'Use the district address of Care Map'), 403);
    }
    if (failsCsrfCheck(c.req.raw, url)) {
      return c.json(errorBody('CSRF_REJECTED', 'The request did not come from Care Map'), 403);
    }
    const read = readConfiguration(c.env as unknown as Record<string, unknown>);
    if ('problem' in read) {
      return c.json(errorBody('CONFIGURATION_ERROR', 'Care Map is not configured correctly'), 503);
    }
    const { configuration } = read;
    c.set('configuration', configuration);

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
      return c.json(
        {
          ...errorBody('NOT_APPROVED', 'This sign-in has no approved User Account', {
            signInReference: reference,
          }),
          syntheticDataLabel: configuration.syntheticDataLabel,
        },
        403,
      );
    }
    await noteSignIn(c.env.DB, account, identity);
    c.set('account', account);
    c.set('now', dependencies.now);
    c.set('newId', dependencies.newId);
    const correlationId = dependencies.newId();
    c.header('X-Correlation-Id', correlationId);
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
        correlationId,
        now: dependencies.now,
        newId: dependencies.newId,
      }),
    );
    await next();
  });

export function createApp(overrides: AppDependencies = {}) {
  const dependencies: Required<AppDependencies> = {
    accessKeys: fetchAccessKeys,
    now: () => Date.now(),
    auditSink: d1AuditSink,
    newId: () => crypto.randomUUID(),
    extendApi: () => undefined,
    ...overrides,
  };
  const baseApp = new Hono<AppEnv>();

  baseApp.use('/api/*', secureHeaders());
  baseApp.use('/api/*', signedIn(dependencies));

  baseApp.onError((err, c) => {
    if (err instanceof AuditUnavailableError) {
      // Fail closed (BEH-047): nothing was saved or shown.
      return c.json(
        errorBody('AUDIT_UNAVAILABLE', 'The Audit Log is unavailable; nothing was saved or shown'),
        503,
      );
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
    return c.json(errorBody('INTERNAL_SERVER_ERROR', 'An unexpected error occurred'), 500);
  });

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
    .get('/me', (c) =>
      c.json({
        user: { userId: c.var.account.userId, displayName: c.var.account.displayName },
        roles: c.var.account.roles,
        permissionSets: c.var.account.permissionSets,
        syntheticDataLabel: c.var.configuration.syntheticDataLabel,
      }),
    )
    .post('/audit/search', async (c) => {
      // The permission is checked first, so every refusal is recorded, malformed or not.
      if (!c.var.account.permissionSets.includes('audit_viewer')) {
        await c.var.audit.record({
          action: 'audit.search',
          moduleId: 'platform',
          outcome: 'refused',
          reason: 'FORBIDDEN',
        });
        return c.json(errorBody('FORBIDDEN', 'The Audit Viewer permission is required'), 403);
      }
      const parsed = auditSearchSchema.safeParse(await c.req.json().catch(() => undefined));
      if (!parsed.success) {
        await c.var.audit.record({
          action: 'audit.search',
          moduleId: 'platform',
          outcome: 'refused',
          reason: 'VALIDATION_ERROR',
        });
        return c.json(errorBody('VALIDATION_ERROR', 'Invalid audit search'), 400);
      }
      const search = parsed.data;
      const result = await searchAuditLog(c.env.DB, search);
      // The viewer's own read is recorded before anything is returned (BEH-049).
      await c.var.audit.record({
        action: 'audit.search',
        moduleId: 'platform',
        outcome: 'granted',
        details: {
          list: 'audit-log',
          filters: { ...search.filters, page: search.page },
          resultCount: result.entries.length,
        },
      });
      return c.json({ ...result, page: search.page, pageSize: PAGE_SIZE });
    })
    .route('/accounts', accountRoutes);

  dependencies.extendApi(apiRoutes);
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
export const app = createApp();
