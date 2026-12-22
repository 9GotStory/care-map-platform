import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { boundariesClient, okBody } from '@/lib/api';

export type Subdistrict = InferResponseType<
  typeof boundariesClient.index.$get,
  200
>['subdistricts'][number];

/** Kept under the Registry, whose API serves them. */
export const boundariesQueryOptions = queryOptions({
  queryKey: [REGISTRY_MODULE.moduleId, 'boundaries'] as const,
  // They change only with the deployment's configuration.
  staleTime: Infinity,
  queryFn: async () =>
    okBody(await boundariesClient.index.$get(), (code) => new Error(code ?? 'UNKNOWN')),
});
