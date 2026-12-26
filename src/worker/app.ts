import { zValidator } from '@hono/zod-validator';
import { createItemSchema } from '@shared/schemas/item';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { checkDatabaseHealth, createItem, listItems } from './repositories/items-repository';

type WorkerBindings = Cloudflare.Env;

const baseApp = new Hono<{ Bindings: WorkerBindings }>();

baseApp.use('/api/*', secureHeaders());

baseApp.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json(
      {
        error: {
          code: err.status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR',
          message: err.message || 'Request failed',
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
        message: 'An unexpected error occurred',
      },
    },
    500,
  );
});

const apiRoutes = new Hono<{ Bindings: WorkerBindings }>()
  .get('/health', async (c) => {
    const databaseOk = await checkDatabaseHealth(c.env.DB);
    if (!databaseOk) {
      return c.json(
        {
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database health check failed',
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
  })
  .get('/items', async (c) => {
    const items = await listItems(c.env.DB);
    return c.json({ items });
  })
  .post(
    '/items',
    zValidator('json', createItemSchema, (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid request payload',
              details: result.error.issues.map((issue) => ({
                path: issue.path.join('.'),
                message: issue.message,
              })),
            },
          },
          400,
        );
      }
      return undefined;
    }),
    async (c) => {
      const { title } = c.req.valid('json');
      const item = await createItem(c.env.DB, title);
      return c.json({ item }, 201);
    },
  );

const app = baseApp.route('/api', apiRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json(
      {
        error: {
          code: 'NOT_FOUND',
          message: `Route ${c.req.method} ${c.req.path} not found`,
        },
      },
      404,
    );
  }

  return c.text('Not Found', 404);
});

export type AppType = typeof app;
export { app };
