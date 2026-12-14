import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { apiClient, okBody } from '@/lib/api';

export type OpenEventList = InferResponseType<(typeof apiClient.api)['open-events']['$get'], 200>;
export type OpenEventEntry = OpenEventList['entries'][number];

/** The server's failure code, when the list cannot be read. */
export class OpenEventsError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The open events every page's strip lists (information architecture §3). An open
 * event is never missed: the list is read again every minute and whenever the
 * user comes back to the page.
 */
export const openEventsQueryOptions = queryOptions({
  queryKey: ['open-events'] as const,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  queryFn: async () =>
    okBody(
      await apiClient.api['open-events'].$get(),
      (code) => new OpenEventsError(code ?? 'UNKNOWN'),
    ),
});

/**
 * How much of the list is known: all of it; part of it (a Module could not report,
 * or reading it again failed after events were listed); or nothing, so that no
 * strip would pass for "nothing is open".
 */
export type OpenEventKnowledge = 'all' | 'part' | 'nothing';

/** The open events as last read, and how much of the list that is. */
export type OpenEvents = ReturnType<typeof useOpenEvents>;

/** The strip's open events as last read, and how much of the list that is. */
export function useOpenEvents({ enabled }: { enabled: boolean }) {
  const query = useQuery({ ...openEventsQueryOptions, enabled });
  const entries = query.data?.entries ?? [];
  // Trying again before any read has succeeded puts the query back to pending, so the
  // failure is kept until a read succeeds: a retry must not pass for "nothing is open".
  const lastReadFailed = query.isError || query.errorUpdatedAt > query.dataUpdatedAt;
  // A failed read after an empty list cannot say that nothing is open.
  const knowledge: OpenEventKnowledge =
    lastReadFailed && entries.length === 0
      ? 'nothing'
      : lastReadFailed || query.data?.incomplete
        ? 'part'
        : 'all';
  return {
    entries,
    knowledge,
    /** Whether reading the list has settled, read or failed: until then nothing is known. */
    settled: query.data !== undefined || lastReadFailed,
    /** When the list was read: how long each event has been open is counted to then. */
    readAt: query.dataUpdatedAt,
    retry: () => void query.refetch(),
    /** Whether the list is being read again, so that a retry is already under way. */
    retrying: query.isFetching,
  };
}
