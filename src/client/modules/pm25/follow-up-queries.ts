import { PM25_MODULE } from '@shared/modules/pm25';
import { followUpListQuerySchema, type FollowUpListQuery } from '@shared/schemas/pm25-follow-up';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useSearchParams } from 'react-router';
import { followUpClient, okBody } from '@/lib/api';
import { pm25Error } from './pm25-error';

export type FollowUpList = InferResponseType<
  (typeof followUpClient)[':episodeId']['people']['$get'],
  200
>;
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
    queryFn: async () =>
      okBody(
        await followUpClient[':episodeId'].people.$get({
          param: { episodeId },
          query: { ...query, page: String(query.page) },
        }),
        pm25Error,
      ),
  });

const { shape } = followUpListQuerySchema;

/**
 * What the address asks of the list, so that back, reload and coming back from a person
 * return to it. A value that means nothing is left out, not sent.
 */
export function useFollowUpAddress() {
  const [search, setSearch] = useSearchParams();
  const asked = Object.fromEntries(
    (['page', 'sort', 'unit'] as const).flatMap((key) => {
      const value = search.get(key);
      return value !== null && shape[key].safeParse(value).success ? [[key, value]] : [];
    }),
  );
  return {
    query: followUpListQuerySchema.parse(asked),
    /** Chooses whom to list and in what order, from the first page; nothing is the ordinary list. */
    choose(choice: { sort?: FollowUpListQuery['sort']; unit?: string }) {
      const params = new URLSearchParams(search);
      for (const [key, value] of Object.entries(choice)) {
        if (value === '' || value === 'place') params.delete(key);
        else params.set(key, value);
      }
      params.delete('page');
      setSearch(params, { replace: true });
    },
  };
}
