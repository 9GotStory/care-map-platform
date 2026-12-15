import { PM25_MODULE } from '@shared/modules/pm25';
import type { ConfirmEpisode } from '@shared/schemas/pm25-episode';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { okBody, pm25EpisodesClient } from '@/lib/api';

export type Episode = InferResponseType<(typeof pm25EpisodesClient)[':episodeId']['$get'], 200>;
export type EpisodeStatus = Episode['status'];
export type TriggeringReading = Episode['triggers'][number];

/** The server's failure code, when there was one: without one, nobody knows what became of the request. */
export class EpisodeError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const episodeError = (code: string | undefined) => new EpisodeError(code);

/** One episode as the server gives it to this reader. */
export const episodeQueryOptions = (episodeId: string) =>
  queryOptions({
    queryKey: [PM25_MODULE.moduleId, 'episode', episodeId] as const,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      okBody(await pm25EpisodesClient[':episodeId'].$get({ param: { episodeId } }), episodeError),
  });

export const confirmEpisode = async (episodeId: string, json: ConfirmEpisode) =>
  okBody(
    await pm25EpisodesClient[':episodeId'].confirm.$post({ param: { episodeId }, json }),
    episodeError,
  );

export const dismissEpisode = async (episodeId: string, reason: string) =>
  okBody(
    await pm25EpisodesClient[':episodeId'].dismiss.$post({
      param: { episodeId },
      json: { reason },
    }),
    episodeError,
  );
