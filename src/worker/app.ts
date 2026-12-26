import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { databaseUnavailable, requireGeographicScope } from './geographic-scope';
import { checkDatabaseHealth } from './repositories/health-repository';
import { listServiceUnits } from './repositories/thaiphc-copy-repository';
import { requireOpenAccount, type AppEnv, type SignInMethod } from './sign-in';
import { userAccountRoutes } from './user-accounts';

/** The second is only for a developer's machine and for tests, as the Test Identity is. */
export function createApp(signInMethod?: SignInMethod, sourceUpdate?: Hono<AppEnv>) {
  const app = new Hono<AppEnv>();

  app.use('/api/*', secureHeaders());
  app.use('/api/*', requireGeographicScope());

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json(
        {
          error: {
            code: err.status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR',
            message: 'คำขอไม่สำเร็จ',
          },
        },
        err.status,
      );
    }

    console.error(`Unhandled error on ${c.req.method} ${c.req.path}`, err);

    return c.json(
      {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
        },
      },
      500,
    );
  });

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json(
        {
          error: {
            code: 'NOT_FOUND',
            message: `ไม่พบ ${c.req.method} ${c.req.path}`,
          },
        },
        404,
      );
    }

    return c.text('Not Found', 404);
  });

  if (signInMethod) {
    app.route('/api', signInMethod.routes);
  }
  if (sourceUpdate) {
    app.route('/api', sourceUpdate);
  }

  const openRoutes = new Hono<AppEnv>()
    .delete('/session', (c) => {
      signInMethod?.signOut(c);
      return c.body(null, 204);
    })
    .get('/health', async (c) => {
      const databaseOk = await checkDatabaseHealth(c.env.DB);
      if (!databaseOk) {
        return databaseUnavailable(c);
      }

      return c.json({
        status: 'ok' as const,
        environment: c.env.APP_ENV,
        database: 'connected' as const,
      });
    });

  const accountRoutes = new Hono<AppEnv>()
    .get('/session', (c) => {
      const { name, role, isSystemAdministrator, serviceUnit } = c.get('userAccount');
      return c.json({ name, role, isSystemAdministrator, serviceUnit });
    })
    .get('/service-units', async (c) => c.json(await listServiceUnits(c.env.DB)))
    .route('/user-accounts', userAccountRoutes);

  // Order matters: whatever is added after the guard needs an open User Account.
  return app
    .route('/api', openRoutes)
    .use('/api/*', requireOpenAccount(signInMethod))
    .route('/api', accountRoutes);
}

export type AppType = ReturnType<typeof createApp>;
