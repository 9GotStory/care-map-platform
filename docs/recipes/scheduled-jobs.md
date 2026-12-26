# Scheduled jobs

Run work on a schedule with a [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/), in the same Worker that serves the app.

## 1. Write the job as a plain function

For example, `src/worker/jobs/purge-old-items.ts`:

```ts
export async function purgeOldItems(db: D1Database): Promise<number> {
  const result = await db
    .prepare(
      "DELETE FROM items WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days')",
    )
    .run();
  return result.meta.changes;
}
```

## 2. Call it from a `scheduled` handler

Replace `src/worker/index.ts`:

```ts
import { app } from './app';
import { purgeOldItems } from './jobs/purge-old-items';

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    const removed = await purgeOldItems(env.DB);
    console.log(`Cron ${controller.cron}: removed ${removed} old items`);
  },
} satisfies ExportedHandler<Cloudflare.Env>;
```

## 3. Declare the schedule in `cloudflare.config.ts`

```ts
import { bindings, defineConfig, triggers } from 'cf/config';

// Inside worker(): runs in every deployed environment.
triggers: [triggers.scheduled({ schedule: '0 18 * * *' })],
```

Schedules use UTC: `0 18 * * *` is 01:00 in Thailand. After a deploy, a new or changed schedule can take up to 15 minutes to start.

## 4. Run it locally

Local development never runs schedules by itself. Start `pnpm dev`, then trigger the handler:

```bash
curl "http://localhost:5173/cdn-cgi/local/scheduled?format=json"
```

A successful run returns `{"outcome":"ok","noRetry":false}`.

## 5. Test it

Add a Worker test, for example `src/worker/scheduled.test.ts`:

```ts
import { createScheduledController, env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import worker from './index';

it('removes only items older than 90 days', async () => {
  await env.DB.prepare(
    "INSERT INTO items (title, created_at) VALUES ('old', '2020-01-01T00:00:00.000Z'), ('new', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
  ).run();

  await worker.scheduled(createScheduledController({ cron: '0 18 * * *' }), env);

  const { results } = await env.DB.prepare('SELECT title FROM items').all<{ title: string }>();
  expect(results.map((row) => row.title)).toEqual(['new']);
});
```
