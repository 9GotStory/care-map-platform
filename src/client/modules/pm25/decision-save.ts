import { PM25_MODULE } from '@shared/modules/pm25';
import type { ConfirmEpisode } from '@shared/schemas/pm25-episode';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { openEventsQueryOptions } from '@/features/open-events/queries';
import { failureCode } from '@/lib/failure-code';
import { confirmEpisode, dismissEpisode, type Episode } from './episode-queries';

type Decision =
  { kind: 'confirmed'; confirmation: ConfirmEpisode } | { kind: 'dismissed'; reason: string };

/** How deciding ended, for the reader who was offered it. */
export type DecisionOutcome =
  | Decision
  /** Another decision came first, so nothing of this one was saved. */
  | { kind: 'overtaken'; resultShown: boolean }
  /** No answer came, and the episode turned out to be decided. */
  | { kind: 'unanswered' };

/** Reads again all that a change of an episode shows in: the Module's own reads, and the strip. */
export function useReadEpisodeAgain() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [PM25_MODULE.moduleId] }),
      queryClient.invalidateQueries({ queryKey: openEventsQueryOptions.queryKey }),
    ]);
}

/** Sends a decision, then reads again all that it changes before it is said to be done. */
export function useDecision(episodeId: string) {
  const readAgain = useReadEpisodeAgain();
  return useMutation({
    // Offline it fails and says so: held back, it would be sent later, unseen, and cannot be undone.
    networkMode: 'always',
    mutationFn: async (decision: Decision) => {
      if (decision.kind === 'confirmed') await confirmEpisode(episodeId, decision.confirmation);
      else await dismissEpisode(episodeId, decision.reason);
    },
    onSuccess: readAgain,
    onError: async (failure) => {
      const code = failureCode(failure);
      if (code === undefined || code === 'EPISODE_ALREADY_DECIDED') await readAgain();
    },
  });
}
export type DecisionSave = ReturnType<typeof useDecision>;

/**
 * How deciding ended, or nothing while it is still to be done. An episode that stopped
 * being a proposal while its form was open was decided by someone else.
 */
export function outcomeOf(
  save: DecisionSave,
  status: Episode['status'],
): DecisionOutcome | undefined {
  if (save.isPending) return undefined;
  if (save.isSuccess) return save.variables;
  const code = failureCode(save.error);
  const decided = status !== 'proposed';
  if (code === 'EPISODE_ALREADY_DECIDED') return { kind: 'overtaken', resultShown: decided };
  if (!decided) return undefined;
  return save.isError && code === undefined
    ? { kind: 'unanswered' }
    : { kind: 'overtaken', resultShown: true };
}
