import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { TransferDecision } from '@shared/schemas/work-queues';
import { workQueuesClient } from '@/lib/api';
import { queueLists, READ_WHEN_ASKED } from './queue-lists';
import { unwrap, WORK_QUEUES_KEY } from './work-queue-queries';

const transfers = workQueuesClient.transfers;

export type ListedTransfer = InferResponseType<(typeof transfers)['$get'], 200>['items'][number];

/** The Transfer requests' list (Spec #4 story 111). */
export const transferLists = queueLists<ListedTransfer>('transfers', {
  page: async (query) => unwrap(await transfers.$get({ query })),
  place: async (handle, query) =>
    unwrap(await transfers[':handle'].place.$get({ param: { handle }, query })),
});

export type TransferView = InferResponseType<(typeof transfers)[':handle']['$get'], 200>;

/** A request with how its Person stands now, by its session-bound handle. */
export const transferQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...WORK_QUEUES_KEY, 'transfers', 'one', handle],
    ...READ_WHEN_ASKED,
    queryFn: async () => unwrap(await transfers[':handle'].$get({ param: { handle } })),
  });

/** The two answers to a request (stories 112, 113). */
export type TransferAnswer = 'approval' | 'rejection';

/** Answers a request, with the reason. */
export async function decideTransfer(
  handle: string,
  answer: TransferAnswer,
  decision: TransferDecision,
) {
  const sent = { param: { handle }, json: decision };
  return answer === 'approval'
    ? unwrap(await transfers[':handle'].approval.$post(sent))
    : unwrap(await transfers[':handle'].rejection.$post(sent));
}
