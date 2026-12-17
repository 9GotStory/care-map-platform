import {
  peopleListQuerySchema,
  type PeopleListQuery,
  type PeopleSort,
} from '@shared/schemas/person';
import { useSearchParams } from 'react-router';
import { askedIn, choosing } from '@/lib/list-address';
import { usePageInAddress } from '@/lib/use-page-in-address';

/** What the people list may be kept to, besides a name, which no address ever holds. */
const FILTERS = [
  'unit',
  'subdistrict',
  'village',
  'level',
  'device',
  'caregiver',
  'incomplete',
  'review',
] as const;
/** What is chosen of them; an empty one is let go. */
export type PeopleChoice = Partial<Record<(typeof FILTERS)[number], string>>;

/** How many filters are in use. */
export const filtersIn = (query: PeopleChoice) =>
  FILTERS.filter((filter) => query[filter] !== undefined).length;

export const isFiltered = (query: PeopleChoice) => filtersIn(query) > 0;

/** Whether two lists are kept to the same people, whichever page or order they are read in. */
export const sameFilters = (one: PeopleChoice, other: PeopleChoice) =>
  FILTERS.every((filter) => one[filter] === other[filter]);

/**
 * What the address asks of the list, so that back, reload and coming back from a person return
 * to it (#1 story 66).
 */
export function usePeopleListAddress() {
  const [search, setSearch] = useSearchParams();
  const [, setPage] = usePageInAddress();
  const query: PeopleListQuery = peopleListQuerySchema.parse(
    askedIn(search, peopleListQuerySchema.shape),
  );
  const change = (changed: Record<string, string | undefined>) =>
    setSearch(choosing(search, changed), { replace: true });
  return {
    query,
    setPage,
    /** Keeps the list to this besides what it is kept to already, from the first page. */
    choose: (choice: PeopleChoice) => change(choice),
    clear: () => change(Object.fromEntries(FILTERS.map((filter) => [filter, '']))),
    /** Puts the list in order of this, or the other way round when it is already. */
    sortBy: (sort: PeopleSort) =>
      change({
        sort: sort === 'name' ? '' : sort,
        order: query.sort === sort && query.order === 'asc' ? 'desc' : '',
      }),
  };
}
