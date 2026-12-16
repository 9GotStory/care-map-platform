import type { Context } from 'hono';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { maySee } from '../permissions';
import { findEpisode, type EpisodeRow } from './episode-repository';

/** Said alike of an episode that never was and of one this account may not see (story 16). */
const EPISODE_NOT_FOUND = {
  code: 'EPISODE_NOT_FOUND',
  message: 'No such episode',
  status: 404,
} as const satisfies Refusal;

/**
 * The episode of the path, if this account may see it as it stands; or its refusal, which
 * reads alike for both and names to the Audit Log alone the episode that was kept back.
 */
export async function visibleEpisode(
  c: Context<AppEnv>,
  episodeId: string,
): Promise<{ episode: EpisodeRow } | { refusal: Refusal }> {
  const episode = await findEpisode(c.env.DB, episodeId);
  return episode && maySee(c.var.account, episode.status)
    ? { episode }
    : { refusal: { ...EPISODE_NOT_FOUND, target: episode?.episodeId } };
}
