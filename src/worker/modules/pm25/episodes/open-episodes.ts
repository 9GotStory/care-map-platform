import { PM25_MODULE, pm25EpisodePath } from '@shared/modules/pm25';
import type { OpenEvent, OpenEventSource } from '../../../platform/modules/open-events';
import { registryContractFrom } from '../../registry/public-contract';
import { EPISODE_ACTIONS } from '../permissions';
import { describeArea } from './area';
import { currentEpisode } from './episode-repository';

/**
 * The PM2.5 Episode proposed or confirmed now, for the strip (Spec #3 stories 15, 16 and
 * 23). The Platform shows a proposal to Event Coordinators only. An episode never becomes
 * anyone's home (story 24).
 */
export async function openPm25Episodes({ db, reachFor }: OpenEventSource): Promise<OpenEvent[]> {
  const episode = await currentEpisode(db);
  if (!episode) return [];
  const opens = { action: EPISODE_ACTIONS.view, path: pm25EpisodePath(episode.episodeId) };
  if (episode.status === 'confirmed') {
    return [
      {
        key: episode.episodeId,
        name: episode.name,
        area: episode.areaDescription,
        state: 'open',
        declaredAt: episode.decidedAt,
        opens,
      },
    ];
  }
  const reach = reachFor(EPISODE_ACTIONS.view, []);
  const names = reach
    ? await registryContractFrom(reach.contracts).subdistrictNames(reach.context)
    : [];
  return [
    {
      key: episode.episodeId,
      name: PM25_MODULE.displayName,
      area: describeArea(episode.subdistrictCodes, names),
      state: 'proposed',
      opens,
    },
  ];
}
