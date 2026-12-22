import { PM25_MODULE } from '@shared/modules/pm25';
import {
  FOLLOW_UP_STATES,
  followUpListQuerySchema,
  type FollowUpListQuery,
} from '@shared/schemas/pm25-follow-up';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useSearchParams } from 'react-router';
import { followUpClient, okBody } from '@/lib/api';
import { askedIn, choosing } from '@/lib/list-address';
import { pm25Error } from './pm25-error';

export type FollowUpList = InferResponseType<
  (typeof followUpClient)[':episodeId']['people']['$get'],
  200
> & {
  /** What it was read for: while another list is read, this one may stand in for it. */
  asked: FollowUpListQuery;
};
export type FollowedPerson = FollowUpList['people'][number];
export type UnitProgress = FollowUpList['progress'][number];

/** Every reading of one episode's follow-up list. */
export const followUpListKey = (episodeId: string) =>
  [PM25_MODULE.moduleId, 'follow-up-list', episodeId] as const;

/** One page of an episode's follow-up list, as the registry and PM2.5 hold it when it is read. */
export const followUpListQueryOptions = (episodeId: string, query: FollowUpListQuery) =>
  queryOptions({
    queryKey: [...followUpListKey(episodeId), query] as const,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<FollowUpList> => ({
      ...(await okBody(
        await followUpClient[':episodeId'].people.$get({
          param: { episodeId },
          query: { ...query, page: String(query.page) },
        }),
        pm25Error,
      )),
      asked: query,
    }),
  });

export type Counts = UnitProgress['inArea'];

/** Everyone counted, whichever state they are in. */
export const totalOf = (counts: Counts) =>
  FOLLOW_UP_STATES.reduce((total, state) => total + counts[state], 0);

/** A unit as the list is filtered by it, and told apart from the others. */
export const unitKeyOf = (unit: UnitProgress['unit']): string =>
  unit.kind === 'unit' ? unit.serviceUnitId : unit.kind;

/**
 * What the address asks of the list, so that back, reload and coming back from a person
 * return to it.
 */
export function useFollowUpAddress() {
  const [search, setSearch] = useSearchParams();
  return {
    query: followUpListQuerySchema.parse(askedIn(search, followUpListQuerySchema.shape)),
    /** Chooses whom to list and in what order, from the first page; nothing is the ordinary list. */
    choose: (choice: { sort?: FollowUpListQuery['sort'] | ''; unit?: string }) =>
      setSearch(choosing(search, choice), { replace: true }),
  };
}
