import { useLocation, useSearchParams } from 'react-router';
import { dataQualityListQuerySchema, type DataQualityListQuery } from '@shared/schemas/work-queues';

/** Where the Data Quality Review queue is; an item's session handle follows it after `#`. */
export const REVIEW_QUEUE_PATH = '/district-work?tab=data-quality';

type ListChoice = Omit<DataQualityListQuery, 'page'>;

const FILTERS = ['type', 'subdistrict', 'village', 'unit'] as const;
const CHOICES = ['state', ...FILTERS, 'sort'] as const;

/** What the address asks of the list; a value that means nothing is left out, not sent. */
function queryIn(search: URLSearchParams): DataQualityListQuery {
  const { shape } = dataQualityListQuerySchema;
  const asked = Object.fromEntries(
    (['page', ...CHOICES] as const).flatMap((key) => {
      const value = search.get(key);
      return value !== null && shape[key].safeParse(value).success ? [[key, value]] : [];
    }),
  );
  return dataQualityListQuerySchema.parse(asked);
}

/**
 * The queue as its address keeps it, so back and reload return to it: the filters, the
 * sort and the page in the query, and the open item's session handle in the fragment,
 * which the browser never sends (Spec #4 story 19).
 */
export function useReviewAddress() {
  const [search, setSearch] = useSearchParams();
  const { pathname, search: text, hash } = useLocation();
  const query = queryIn(search);
  return {
    query,
    filtered: FILTERS.some((filter) => query[filter] !== undefined),
    /** The open item's handle, or an empty string. */
    selected: hash.slice(1),
    /** The address of the list alone, or with one of its items open; on this page unless said. */
    addressOf(handle = '', page = query.page) {
      const params = new URLSearchParams(search);
      if (page === 1) params.delete('page');
      else params.set('page', String(page));
      const list = page === query.page ? text : `?${params}`;
      return `${pathname}${list}${handle && `#${handle}`}`;
    },
    /** Chooses what to list: from its first page, with no item open. */
    choose(choice: { [K in keyof ListChoice]?: ListChoice[K] | '' }) {
      const params = new URLSearchParams(search);
      for (const [key, value] of Object.entries(choice)) {
        if (value === '' || value === undefined) params.delete(key);
        else params.set(key, value);
      }
      params.delete('page');
      setSearch(params, { replace: true });
    },
  };
}

export type ReviewAddress = ReturnType<typeof useReviewAddress>;
