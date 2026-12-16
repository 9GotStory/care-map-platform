import { useLocation, useSearchParams } from 'react-router';
import {
  dataQualityListQuerySchema,
  type DataQualityListQuery,
  type duplicateListQuerySchema,
} from '@shared/schemas/work-queues';

/** Where the Data Quality Review queue is; an item's session handle follows it after `#`. */
export const REVIEW_QUEUE_PATH = '/district-work?tab=data-quality';
/** Where the possible duplicates are (#60), its open pair after `#` too. */
export const DUPLICATE_QUEUE_PATH = '/district-work?tab=duplicates';

/** What a queue's list may be asked for; the possible duplicates have no type to choose. */
type ListSchema = typeof dataQualityListQuerySchema | typeof duplicateListQuerySchema;

type ListChoice = Omit<DataQualityListQuery, 'page'>;

const FILTERS = ['type', 'subdistrict', 'village', 'unit'] as const;
const CHOICES = ['state', ...FILTERS, 'sort'] as const;

/** What the address asks of the list; a value that means nothing is left out, not sent. */
function queryIn(search: URLSearchParams, schema: ListSchema): DataQualityListQuery {
  const shape: Partial<typeof dataQualityListQuerySchema.shape> = schema.shape;
  const asked = Object.fromEntries(
    (['page', ...CHOICES] as const).flatMap((key) => {
      const value = search.get(key);
      return value !== null && shape[key]?.safeParse(value).success ? [[key, value]] : [];
    }),
  );
  return schema.parse(asked);
}

/**
 * A queue as its address keeps it, so back and reload return to it: the filters, the
 * sort and the page in the query, and the open item's session handle in the fragment,
 * which the browser never sends (Spec #4 story 19).
 */
export function useReviewAddress(schema: ListSchema = dataQualityListQuerySchema) {
  const [search, setSearch] = useSearchParams();
  const { pathname, search: text, hash } = useLocation();
  const query = queryIn(search, schema);
  return {
    query,
    /** Whether the list can be narrowed to one type of item. */
    byType: 'type' in schema.shape,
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
