import {
  queryOptions,
  type QueryClient,
  type QueryKey,
  type UseQueryOptions,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { DataQualityListQuery, ItemConfirmation } from '@shared/schemas/work-queues';
import { workQueuesClient } from '@/lib/api';
import { unwrap, WORK_QUEUES_KEY } from './work-queue-queries';

const items = workQueuesClient['data-quality'];

export type ListedItem = InferResponseType<(typeof items)['$get'], 200>['items'][number];

/**
 * Every read gives an item another handle, so neither the list nor an open item is read
 * again behind the reader's back: the open row would lose its mark.
 */
export const READ_WHEN_ASKED = {
  retry: false,
  gcTime: 0,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

/** What is asked of a list, as the address of the request carries it. */
type Asked = { page: string } & Omit<DataQualityListQuery, 'page'>;

/** A queue's list, whichever queue it is: its pages, and where an item stands in them. */
export interface QueueLists<Item> {
  page: (
    query: DataQualityListQuery,
  ) => UseQueryOptions<QueuePage<Item>, Error, QueuePage<Item>, QueryKey>;
  place: (
    handle: string,
    query: DataQualityListQuery,
  ) => UseQueryOptions<Place, Error, Place, QueryKey>;
}
export interface QueuePage<Item> {
  items: Item[];
  hasMore: boolean;
}
interface Place {
  page: number;
  index: number;
  listed: boolean;
}

export const queueLists = <Item>(
  queue: string,
  read: {
    page: (query: Asked) => Promise<QueuePage<Item>>;
    place: (handle: string, query: Asked) => Promise<Place>;
  },
): QueueLists<Item> => ({
  /**
   * A page of the list; held no longer than it is shown. The page before stands in only
   * while a page is turned: an open item is never shown among the decided.
   */
  page: ({ page, ...choice }) => ({
    queryKey: [...WORK_QUEUES_KEY, queue, 'list', JSON.stringify(choice), page],
    ...READ_WHEN_ASKED,
    queryFn: () => read.page({ page: String(page), ...choice }),
  }),
  /**
   * Where an item stands in the list these choices show, or where it stood once decided. The
   * server says it, for a list read again gives every row another handle.
   */
  place: (handle, query) => {
    // The place is in the whole list, whatever page of it is shown.
    const choice = { ...query, page: '1' };
    return {
      queryKey: [...WORK_QUEUES_KEY, queue, 'place', handle, choice],
      ...READ_WHEN_ASKED,
      queryFn: () => read.place(handle, choice),
    };
  },
});

/** The Data Quality Review queue's list. */
export const reviewLists = queueLists<ListedItem>('data-quality', {
  page: async (query) => unwrap(await items.$get({ query })),
  place: async (handle, query) =>
    unwrap(await items[':handle'].place.$get({ param: { handle }, query })),
});

/** Long enough for the list read before opening an item to be the one then shown. */
const HANDED_OVER = { staleTime: 0, gcTime: 10_000 } as const;

/**
 * The item that follows this one, and its page: the one now standing where it stood, or
 * after the last the first still listed (Spec #4 story 9). None when nothing is left.
 */
export async function itemAfter<Item extends { handle: string }>(
  client: QueryClient,
  lists: QueueLists<Item>,
  handle: string,
  query: DataQualityListQuery,
): Promise<{ handle: string; page: number } | null> {
  const listOn = async (page: number) =>
    (await client.fetchQuery({ ...lists.page({ ...query, page }), ...HANDED_OVER })).items;
  const place = await client.fetchQuery({ ...lists.place(handle, query), ...HANDED_OVER });
  const there = await listOn(place.page);
  const following = there[place.index];
  if (following) return { handle: following.handle, page: place.page };
  const first = (place.page === 1 ? there : await listOn(1))[0];
  return first ? { handle: first.handle, page: 1 } : null;
}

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
