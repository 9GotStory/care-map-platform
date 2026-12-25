import { PM25_MODULE } from '@shared/modules/pm25';
import type { HistorySpan } from '@shared/schemas/air-quality';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, readingHistoryClient } from '@/lib/api';
import { pm25Error } from './pm25-error';

const history = readingHistoryClient[':subdistrictCode'].history;

export type ReadingHistory = InferResponseType<typeof history.$get, 200>;
export type PeriodHistory = ReadingHistory['history'][number];
export type HistoryEntry = PeriodHistory['entries'][number];
export type HistoryReading = Extract<HistoryEntry, { kind: 'reading' }>;
export type HistoryGap = Extract<HistoryEntry, { kind: 'gap' }>;

/** Read again as the watch view is, and for the same reason: only the server says what is Stale. */
export const readingHistoryQueryOptions = (subdistrictCode: string, span: HistorySpan) =>
  queryOptions({
    queryKey: [PM25_MODULE.moduleId, 'watch', subdistrictCode, 'history', span] as const,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    networkMode: 'always',
    queryFn: async () =>
      okBody(await history.$get({ param: { subdistrictCode }, query: { span } }), pm25Error),
  });
