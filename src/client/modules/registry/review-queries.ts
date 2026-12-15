import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { DataQualityListQuery, ItemConfirmation } from '@shared/schemas/work-queues';
import { workQueuesClient } from '@/lib/api';
import { unwrap, WORK_QUEUES_KEY } from './work-queue-queries';

const items = workQueuesClient['data-quality'];

export type ReviewPage = InferResponseType<(typeof items)['$get'], 200>;
export type ListedItem = ReviewPage['items'][number];

/**
 * Every read gives an item another handle, so neither the list nor an open item is read
 * again behind the reader's back: the open row would lose its mark.
 */
const READ_WHEN_ASKED = {
  retry: false,
  gcTime: 0,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

/**
 * A page of the Data Quality Review queue; held no longer than it is shown. The page before
 * stands in only while a page is turned: an open item is never shown among the decided.
 */
export const reviewPageQueryOptions = ({ page, ...choice }: DataQualityListQuery) =>
  queryOptions({
    queryKey: [...WORK_QUEUES_KEY, 'data-quality', 'list', JSON.stringify(choice), page] as const,
    ...READ_WHEN_ASKED,
    queryFn: async () => unwrap(await items.$get({ query: { page: String(page), ...choice } })),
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
