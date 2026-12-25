import { PM25_MODULE } from '@shared/modules/pm25';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, watchClient } from '@/lib/api';
import { pm25Error } from './pm25-error';

export type WatchView = InferResponseType<typeof watchClient.index.$get, 200>;
export type WatchedSubdistrict = WatchView['subdistricts'][number];
export type WatchedReading = WatchedSubdistrict['readings'][number];

/**
 * How a page of readings or of an episode is kept up to date: read again every minute, and
 * offline the read fails and says so instead of waiting.
 */
export const KEPT_UP_TO_DATE = {
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  networkMode: 'always',
} as const;

/**
 * The readings as the server states them. A reading grows Stale while the page is
 * open, and only the server says so, so the view is read again every minute.
 * Offline, the read says so (KEPT_UP_TO_DATE): a wait would leave an old
 * "ปัจจุบัน" on screen with nothing beside it.
 */
export const watchQueryOptions = queryOptions({
  queryKey: [PM25_MODULE.moduleId, 'watch'] as const,
  ...KEPT_UP_TO_DATE,
  queryFn: async () => okBody(await watchClient.index.$get(), pm25Error),
});
