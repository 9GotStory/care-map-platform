import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { UnitAssignment } from '@shared/schemas/work-queues';
import { okBody, workQueuesClient } from '@/lib/api';
import type { FigureReading } from '@/modules/manifest';
import { PeopleRequestError } from './people-queries';

export type UnassignedPage = InferResponseType<
  (typeof workQueuesClient)['unassigned']['$get'],
  200
>;
export type UnassignedPerson = UnassignedPage['people'][number];

export const unwrap = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(
  response: R,
) => okBody(response, (code) => new PeopleRequestError(code));

/** The root of the queues' query keys, so a decision can invalidate what it changed. */
export const WORK_QUEUES_KEY = ['work-queues'] as const;

/** How many items each built queue holds (Spec #4 stories 2, 3). */
export const queueCountsQueryOptions = queryOptions({
  queryKey: [...WORK_QUEUES_KEY, 'counts'] as const,
  retry: false,
  queryFn: async () => unwrap(await workQueuesClient.counts.$get()),
});

/** A page of the Unassigned queue; held no longer than it is shown. */
export const unassignedPageQueryOptions = (page: number) =>
  queryOptions({
    queryKey: [...WORK_QUEUES_KEY, 'unassigned', page] as const,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      unwrap(await workQueuesClient.unassigned.$get({ query: { page: String(page) } })),
  });

/** Assigns a unit to one Unassigned Person, with the reason (Spec #4 story 91). */
export async function assignUnit(handle: string, assignment: UnitAssignment) {
  return unwrap(
    await workQueuesClient.unassigned[':handle'].assignment.$post({
      param: { handle },
      json: assignment,
    }),
  );
}

type QueueCounts = InferResponseType<(typeof workQueuesClient)['counts']['$get'], 200>;

/** The size of a queue as a figure; an unread one is never drawn as nought. */
function useQueueFigure(sizeOf: (counts: QueueCounts) => number): FigureReading {
  const counts = useQuery(queueCountsQueryOptions);
  if (counts.data) return { status: 'known', value: sizeOf(counts.data) };
  return counts.isError ? { status: 'unknown' } : { status: 'loading' };
}

export const useUnassignedFigure = () => useQueueFigure((counts) => counts.unassigned.open);
export const useDataQualityFigure = () => useQueueFigure((counts) => counts.dataQuality.open);
export const usePossibleDuplicatesFigure = () =>
  useQueueFigure((counts) => counts.possibleDuplicates.open);
export const useTransfersFigure = () => useQueueFigure((counts) => counts.transfers.open);
