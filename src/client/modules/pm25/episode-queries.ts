import { PM25_MODULE } from '@shared/modules/pm25';
import type { AdjustEpisodeArea, ConfirmEpisode } from '@shared/schemas/pm25-episode';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, pm25EpisodesClient } from '@/lib/api';
import { pm25Error } from './pm25-error';

export type Episode = InferResponseType<(typeof pm25EpisodesClient)[':episodeId']['$get'], 200>;
export type EpisodeStatus = Episode['status'];
export type TriggeringReading = Episode['triggers'][number];

/**
 * One episode as the server gives it to this reader. A colleague may decide it while the page
 * is open, so it is read again as often as the strip above it; offline, the read says so.
 */
export const episodeQueryOptions = (episodeId: string) =>
  queryOptions({
    queryKey: [PM25_MODULE.moduleId, 'episode', episodeId] as const,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    networkMode: 'always',
    queryFn: async () =>
      okBody(await pm25EpisodesClient[':episodeId'].$get({ param: { episodeId } }), pm25Error),
  });

export const confirmEpisode = async (episodeId: string, json: ConfirmEpisode) =>
  okBody(
    await pm25EpisodesClient[':episodeId'].confirm.$post({ param: { episodeId }, json }),
    pm25Error,
  );

export const dismissEpisode = async (episodeId: string, reason: string) =>
  okBody(
    await pm25EpisodesClient[':episodeId'].dismiss.$post({
      param: { episodeId },
      json: { reason },
    }),
    pm25Error,
  );

export const adjustEpisodeArea = async (episodeId: string, json: AdjustEpisodeArea) =>
  okBody(
    await pm25EpisodesClient[':episodeId'].area.$post({ param: { episodeId }, json }),
    pm25Error,
  );
