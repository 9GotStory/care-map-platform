import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { AuditFilters } from '@shared/schemas/audit-search';
import type { InferResponseType } from 'hono/client';
import { apiClient, okBody } from '@/lib/api';

export type { AuditFilters };
export type AuditEntry = InferResponseType<
  typeof apiClient.api.audit.search.$post,
  200
>['entries'][number];

/** The server's refusal or failure code, so the screen can say what happened. */
export class AuditSearchError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Filters travel in the request body: a target reference may be a Person ID, never put in an address. */
export function auditSearchOptions(filters: AuditFilters, page: number) {
  return queryOptions({
    queryKey: ['audit-search', filters, page] as const,
    placeholderData: keepPreviousData,
    // Every read is audited on the server, so a read is never repeated behind the user's back.
    staleTime: Infinity,
    retry: false,
    queryFn: async () =>
      okBody(
        await apiClient.api.audit.search.$post({ json: { filters, page } }),
        (code) => new AuditSearchError(code ?? 'UNKNOWN'),
      ),
  });
}
