import { PM25_MODULE } from '@shared/modules/pm25';
import type { RecordProtectionAction } from '@shared/schemas/pm25-protection';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, protectionClient } from '@/lib/api';
import { pm25Error } from './pm25-error';

export type Protection = InferResponseType<
  (typeof protectionClient)[':episodeId']['protection-actions']['$get'],
  200
>;
export type ProtectionAction = Protection['actions'][number];
export type ProtectionTotal = Protection['totals'][number];

/** An open episode's Protection Actions, and what recording one is chosen from. */
export const protectionQueryOptions = (episodeId: string) =>
  queryOptions({
    queryKey: [PM25_MODULE.moduleId, 'protection-actions', episodeId] as const,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      okBody(
        await protectionClient[':episodeId']['protection-actions'].$get({ param: { episodeId } }),
        pm25Error,
      ),
  });

export const recordProtectionAction = async (episodeId: string, json: RecordProtectionAction) =>
  okBody(
    await protectionClient[':episodeId']['protection-actions'].$post({
      param: { episodeId },
      json,
    }),
    pm25Error,
  );
