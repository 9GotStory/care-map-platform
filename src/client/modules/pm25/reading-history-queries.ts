import { PM25_MODULE } from '@shared/modules/pm25';
import type { HistorySpan } from '@shared/schemas/air-quality';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, readingHistoryClient } from '@/lib/api';
import { pm25Error } from './pm25-error';
import { KEPT_UP_TO_DATE } from './watch-queries';

const history = readingHistoryClient[':subdistrictCode'].history;

export type ReadingHistory = InferResponseType<typeof history.$get, 200>;
export type PeriodHistory = ReadingHistory['history'][number];
export type HistoryEntry = PeriodHistory['entries'][number];
export type HistoryReading = Extract<HistoryEntry, { kind: 'reading' }>;
export type HistoryGap = Extract<HistoryEntry, { kind: 'gap' }>;

/** The readings of one averaging period, without its gaps. */
export const readingsOf = ({ entries }: PeriodHistory): HistoryReading[] =>
  entries.filter((entry) => entry.kind === 'reading');

/** Every span of one subdistrict's history. */
export const readingHistoryKey = (subdistrictCode: string) =>
  [PM25_MODULE.moduleId, 'watch', subdistrictCode, 'history'] as const;

/** Read again as the watch view is, and for the same reason: only the server says what is Stale. */
export const readingHistoryQueryOptions = (subdistrictCode: string, span: HistorySpan) =>
  queryOptions({
    queryKey: [...readingHistoryKey(subdistrictCode), span] as const,
    ...KEPT_UP_TO_DATE,
    queryFn: async () =>
      okBody(await history.$get({ param: { subdistrictCode }, query: { span } }), pm25Error),
  });
