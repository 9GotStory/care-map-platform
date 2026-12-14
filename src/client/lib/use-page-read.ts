import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

/** Where a page's read stands: still under way, failed, or ready to show. */
export interface PageRead {
  status: 'loading' | 'failed' | 'ready';
  /** The last failure, kept while the read is tried again. */
  failure: Error | null;
  /** Whether the read is under way again, so that a retry is already sent. */
  retrying: boolean;
  retry: () => void;
}

/**
 * A page's read as the user should see it. Trying again before any read has
 * succeeded puts a query back to pending and clears its error, so the failure is
 * kept until a read succeeds: the banner stays, saying it is reading, instead of
 * vanishing under the user's thumb.
 */
export function usePageRead(query: UseQueryResult<unknown, Error>): PageRead {
  const [failure, setFailure] = useState<Error | null>(null);
  if (query.error !== null && query.error !== failure) setFailure(query.error);
  const lastReadFailed = query.isError || query.errorUpdatedAt > query.dataUpdatedAt;
  // A page kept from before (paging, a new filter) stands in while the next one is read, but
  // never for a read that failed: trying it again must not show the earlier page as if it were it.
  const showable = query.data !== undefined && !(query.isPlaceholderData && lastReadFailed);
  return {
    status: showable ? 'ready' : lastReadFailed ? 'failed' : 'loading',
    failure: query.error ?? failure,
    retrying: query.isFetching,
    retry: () => void query.refetch(),
  };
}

/** The server's failure code, when the request error carries one. */
export function failureCode(failure: Error | null): string | undefined {
  return failure !== null && 'code' in failure && typeof failure.code === 'string'
    ? failure.code
    : undefined;
}
