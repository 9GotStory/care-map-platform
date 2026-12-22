import {
  eventListQuerySchema,
  type EventListQuery,
  type EventListSort,
} from '@shared/schemas/flood-event';
import { useSearchParams } from 'react-router';
import { askedIn, choosing } from '@/lib/list-address';
import { usePageInAddress } from '@/lib/use-page-in-address';

/** What an event's list may be kept to, besides its page. */
const FILTERS = ['unit', 'village', 'status', 'device'] as const;
/** What is chosen of them; an empty one is let go. */
export type EventListChoice = Partial<Record<(typeof FILTERS)[number], string>>;

export const isFiltered = (query: EventListChoice) =>
  FILTERS.some((filter) => query[filter] !== undefined);

/** Whether two lists are kept to the same people, whichever page of them is read. */
export const sameFilters = (one: EventListChoice, other: EventListChoice) =>
  FILTERS.every((filter) => one[filter] === other[filter]);

/** Tells one choice of filters from another. */
export const filterKey = (query: EventListChoice) =>
  FILTERS.map((filter) => query[filter] ?? '').join('|');

/** The way to the list behind a figure, for a link to it. */
export interface ListLink {
  to: { search: string };
  onClick: () => void;
}

/**
 * What the address asks of the list, so that back, reload and coming back from a person
 * return to it.
 */
export function useEventListAddress() {
  const [search, setSearch] = useSearchParams();
  const [, setPage] = usePageInAddress();
  const query: EventListQuery = eventListQuerySchema.parse(
    askedIn(search, eventListQuerySchema.shape),
  );
  const choose = (choice: EventListChoice) =>
    setSearch(choosing(search, choice), { replace: true });
  return {
    query,
    setPage,
    /** Keeps the list to this besides what it is kept to already, from the first page. */
    choose,
    clear: () => choose(Object.fromEntries(FILTERS.map((filter) => [filter, '']))),
    /** Sorts it by another column, from the first page; by its own order, the address says nothing. */
    sortBy: (sort: EventListSort) =>
      setSearch(choosing(search, { sort: sort === 'order' ? '' : sort }), { replace: true }),
    /** The address of the list kept to this and nothing else. */
    only: (choice: EventListChoice): ListLink['to'] => ({
      search: choosing(new URLSearchParams(), choice).toString(),
    }),
  };
}
