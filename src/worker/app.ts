import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { checkDatabaseHealth } from './repositories/health-repository';

type WorkerBindings = Cloudflare.Env;

const baseApp = new Hono<{ Bindings: WorkerBindings }>();

baseApp.use('/api/*', secureHeaders());

baseApp.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json(
      {
        error: {
          code: err.status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR',
          message: err.message || 'คำขอไม่สำเร็จ',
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

const apiRoutes = new Hono<{ Bindings: WorkerBindings }>().get('/health', async (c) => {
  const databaseOk = await checkDatabaseHealth(c.env.DB);
  if (!databaseOk) {
    return c.json(
      {
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'ติดต่อฐานข้อมูลไม่ได้',
        },
      },
      503,
    );
  }

  return c.json({
    status: 'ok' as const,
    environment: c.env.APP_ENV,
    database: 'connected' as const,
  });
});

const app = baseApp.route('/api', apiRoutes);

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

export type AppType = typeof app;
export { app };
