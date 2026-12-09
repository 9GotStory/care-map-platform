import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';

export interface AuditFilters {
  actorId?: string;
  action?: string;
  outcome?: 'granted' | 'refused' | 'failed';
  moduleId?: string;
  targetReference?: string;
  from?: string;
  to?: string;
}

export interface AuditEntry {
  auditEventId: string;
  occurredAt: string;
  actorType: 'user' | 'system';
  actorId: string;
  action: string;
  moduleId: string;
  targetReference: string | null;
  outcome: 'granted' | 'refused' | 'failed';
  reason: string | null;
  correlationId: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
}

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
    queryFn: async (): Promise<AuditPage> => {
      const response = await apiClient.api.audit.search.$post({ json: { filters, page } });
      if (response.ok) return (await response.json()) as AuditPage;
      const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
      throw new AuditSearchError(body.error?.code ?? 'UNKNOWN');
    },
  });
}
