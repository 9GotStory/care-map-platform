import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { ItemConfirmation } from '@shared/schemas/work-queues';
import { workQueuesClient } from '@/lib/api';
import { queueLists, READ_WHEN_ASKED } from './queue-lists';
import { unwrap, WORK_QUEUES_KEY } from './work-queue-queries';

const items = workQueuesClient['data-quality'];

export type ListedItem = InferResponseType<(typeof items)['$get'], 200>['items'][number];

/** The Data Quality Review queue's list. */
export const reviewLists = queueLists<ListedItem>('data-quality', {
  page: async (query) => unwrap(await items.$get({ query })),
  place: async (handle, query) =>
    unwrap(await items[':handle'].place.$get({ param: { handle }, query })),
});

export type ReviewView = InferResponseType<(typeof items)[':handle']['$get'], 200>;

/** An item's resolution view, by its session-bound handle. */
export const reviewQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...WORK_QUEUES_KEY, 'data-quality', 'one', handle] as const,
    ...READ_WHEN_ASKED,
    queryFn: async () => unwrap(await items[':handle'].$get({ param: { handle } })),
  });

/** Confirms an item's record as it stands, for the values its view showed (Spec #4 story 43). */
export async function confirmItem(handle: string, confirmation: ItemConfirmation) {
  return unwrap(
    await items[':handle'].confirmation.$post({ param: { handle }, json: confirmation }),
  );
}
