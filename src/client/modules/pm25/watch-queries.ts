import { PM25_MODULE } from '@shared/modules/pm25';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, watchClient } from '@/lib/api';

export type WatchView = InferResponseType<typeof watchClient.index.$get, 200>;
export type WatchedSubdistrict = WatchView['subdistricts'][number];
export type WatchedReading = WatchedSubdistrict['readings'][number];

/** The server's failure code, when the watch view cannot be read. */
export class WatchError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The readings as the server states them. A reading grows Stale while the page is
 * open, and only the server says so, so the view is read again every minute.
 * Offline, the read fails and says so instead of waiting: a wait would leave an old
 * "ปัจจุบัน" on screen with nothing beside it.
 */
export const watchQueryOptions = queryOptions({
  queryKey: [PM25_MODULE.moduleId, 'watch'] as const,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  networkMode: 'always',
  queryFn: async () =>
    okBody(await watchClient.index.$get(), (code) => new WatchError(code ?? 'UNKNOWN')),
});
