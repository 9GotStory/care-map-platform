import { queryOptions } from '@tanstack/react-query';
import type { ModuleId, ModuleStatusChange } from '@shared/schemas/modules';
import type { InferResponseType } from 'hono/client';
import { apiClient, okBody } from '@/lib/api';

export type ModuleView = InferResponseType<
  (typeof apiClient.api)['module-activation']['$get'],
  200
>['modules'][number];

/** The server's refusal or failure code, so the screen can say what happened. */
export class ModuleRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const unwrap = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(response: R) =>
  okBody(response, (code) => new ModuleRequestError(code));

export const modulesQueryOptions = queryOptions({
  queryKey: ['module-activation'] as const,
  retry: false,
  queryFn: async () => unwrap(await apiClient.api['module-activation'].$get()),
});

export async function changeModuleStatus(moduleId: ModuleId, input: ModuleStatusChange) {
  return unwrap(
    await apiClient.api['module-activation'][':moduleId'].$post({
      param: { moduleId },
      json: input,
    }),
  );
}
