import { app } from './app';
import { createScheduledHandler } from './scheduled';

/** The Worker: HTTP requests go to the app, the cron trigger runs the outbox dispatcher. */
export default {
  fetch: app.fetch,
  scheduled: createScheduledHandler(),
} satisfies ExportedHandler<Cloudflare.Env>;
