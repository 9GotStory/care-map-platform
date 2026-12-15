import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { WORK_QUEUES_KEY } from './work-queue-queries';

const DRAFTS_KEY = [...WORK_QUEUES_KEY, 'data-quality', 'reason'] as const;

/**
 * The reason typed for an item, kept while another item or a Person's page is looked at.
 * It stays in this page's memory only, under the item's session handle: a reload, or the
 * decision itself, lets it go.
 */
export function useReasonDraft(itemHandle: string) {
  const client = useQueryClient();
  const key = [...DRAFTS_KEY, itemHandle];
  const [reason, setReason] = useState(() => client.getQueryData<string>(key) ?? '');
  return {
    reason,
    setReason(value: string) {
      client.setQueryDefaults(DRAFTS_KEY, { gcTime: Infinity });
      client.setQueryData(key, value);
      setReason(value);
    },
    forget: () => client.removeQueries({ queryKey: key }),
  };
}
