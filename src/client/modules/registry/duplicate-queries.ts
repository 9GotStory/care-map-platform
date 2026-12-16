import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { NotTheSame } from '@shared/schemas/work-queues';
import { workQueuesClient } from '@/lib/api';
import { queueLists, READ_WHEN_ASKED } from './review-queries';
import { unwrap, WORK_QUEUES_KEY } from './work-queue-queries';

const pairs = workQueuesClient.duplicates;

export type ListedPair = InferResponseType<(typeof pairs)['$get'], 200>['items'][number];

/** The possible duplicates' list (Spec #4 story 56). */
export const duplicateLists = queueLists<ListedPair>('duplicates', {
  page: async (query) => unwrap(await pairs.$get({ query })),
  place: async (handle, query) =>
    unwrap(await pairs[':handle'].place.$get({ param: { handle }, query })),
});

export type PairView = InferResponseType<(typeof pairs)[':handle']['$get'], 200>;

/** A pair with both records in full, by its session-bound handle (story 57). */
export const pairQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...WORK_QUEUES_KEY, 'duplicates', 'one', handle],
    ...READ_WHEN_ASKED,
    queryFn: async () => unwrap(await pairs[':handle'].$get({ param: { handle } })),
  });

/** Marks a pair as not the same Person, so that no check raises it again (story 58). */
export async function markNotSame(handle: string, mark: NotTheSame) {
  return unwrap(await pairs[':handle']['not-the-same'].$post({ param: { handle }, json: mark }));
}
