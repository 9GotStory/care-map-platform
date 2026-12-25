import { useLocation, useSearchParams } from 'react-router';
import { askedIn, choosing } from '@/lib/list-address';
import {
  dataQualityListQuerySchema,
  type DataQualityListQuery,
  type duplicateListQuerySchema,
} from '@shared/schemas/work-queues';

/** Where the Data Quality Review queue is; an item's session handle follows it after `#`. */
export const REVIEW_QUEUE_PATH = '/district-work?tab=data-quality';
/** Where the possible duplicates are (#60), its open pair after `#` too. */
export const DUPLICATE_QUEUE_PATH = '/district-work?tab=duplicates';

/** Where the Transfer requests are (#59), the open one after `#` too. */
export const TRANSFER_QUEUE_PATH = '/district-work?tab=transfers';

/** The page of a unit's own Transfer requests, and what it is called wherever it is named (#59). */
export const UNIT_TRANSFERS_PATH = '/people/transfer-requests';
export const UNIT_TRANSFERS_TITLE = 'คำขอโอนของหน่วย';

/** What a queue's list may be asked for; the possible duplicates have no type to choose. */
type ListSchema = typeof dataQualityListQuerySchema | typeof duplicateListQuerySchema;

type ListChoice = Omit<DataQualityListQuery, 'page'>;

const FILTERS = ['type', 'subdistrict', 'village', 'unit'] as const;

/** What the address asks of the list; a value that means nothing is left out, not sent. */
function queryIn(search: URLSearchParams, schema: ListSchema): DataQualityListQuery {
  return schema.parse(askedIn(search, schema.shape));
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
      setSearch(choosing(search, choice), { replace: true });
    },
  };
}

export type ReviewAddress = ReturnType<typeof useReviewAddress>;
