import { PM25_MODULE } from '@shared/modules/pm25';
import type { ConfirmEpisode } from '@shared/schemas/pm25-episode';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { openEventsQueryOptions } from '@/features/open-events/queries';
import { failureCode } from '@/lib/failure-code';
import { ConfirmForm, type ConfirmDraft } from './confirm-form';
import { DismissForm } from './dismiss-form';
import {
  confirmEpisode,
  dismissEpisode,
  episodeQueryOptions,
  type Episode,
} from './episode-queries';
import { DECISION_REFUSAL } from './pm25-labels';

type Decision =
  { kind: 'confirmed'; confirmation: ConfirmEpisode } | { kind: 'dismissed'; reason: string };

/** How a decision ended, once the page shows the episode as it now stands. */
export type DecisionOutcome =
  | Decision
  /** Another decision came first, so this one was not saved. */
  | { kind: 'overtaken' }
  /** No answer came, and the episode turned out to be decided. */
  | { kind: 'unanswered' };

/** Confirming or dismissing a proposal, for an Event Coordinator (Spec #3 stories 17, 18, 21). */
export function EpisodeDecision({
  episode: { episodeId, subdistrictCodes },
  offered,
  onDecided,
}: {
  episode: Episode;
  offered: NonNullable<Episode['decision']>;
  onDecided: (outcome: DecisionOutcome) => void;
}) {
  const queryClient = useQueryClient();
  const [dismissing, setDismissing] = useState(false);
  // Kept here, so that turning to dismiss and back loses nothing.
  const [draft, setDraft] = useState<ConfirmDraft>(() => ({
    name: '',
    chosen: new Set(subdistrictCodes),
  }));

  const readAgain = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [PM25_MODULE.moduleId] }),
      queryClient.invalidateQueries({ queryKey: openEventsQueryOptions.queryKey }),
    ]);
  const decide = useMutation({
    mutationFn: async (decision: Decision) => {
      if (decision.kind === 'confirmed') await confirmEpisode(episodeId, decision.confirmation);
      else await dismissEpisode(episodeId, decision.reason);
    },
    onSuccess: async (_answer, decision) => {
      await readAgain();
      onDecided(decision);
    },
    onError: async (failure) => {
      const code = failureCode(failure);
      if (code !== undefined && code !== 'EPISODE_ALREADY_DECIDED') return;
      await readAgain();
      const now = queryClient.getQueryData(episodeQueryOptions(episodeId).queryKey);
      if (now === undefined || now.status === 'proposed') return;
      onDecided({ kind: code === undefined ? 'unanswered' : 'overtaken' });
    },
  });

  // Back from dismissing, the keyboard is on the button that opened it.
  const dismissButton = useRef<HTMLButtonElement>(null);
  const wentBack = useRef(false);
  useEffect(() => {
    if (dismissing || !wentBack.current) return;
    wentBack.current = false;
    dismissButton.current?.focus();
  }, [dismissing]);

  const form = {
    saving: decide.isPending,
    clearFailure: decide.reset,
    failure: decide.isError && (
      <SaveFailure key={decide.submittedAt} failure={decide.error} reasons={DECISION_REFUSAL} />
    ),
  };
  const turnTo = (toDismiss: boolean) => {
    decide.reset();
    wentBack.current = !toDismiss;
    setDismissing(toDismiss);
  };
  return dismissing ? (
    <DismissForm
      {...form}
      onDismiss={(reason) => decide.mutate({ kind: 'dismissed', reason })}
      onBack={() => turnTo(false)}
    />
  ) : (
    <ConfirmForm
      {...form}
      draft={draft}
      setDraft={setDraft}
      subdistricts={offered.subdistricts}
      onConfirm={(confirmation) => decide.mutate({ kind: 'confirmed', confirmation })}
      onDismiss={() => turnTo(true)}
      dismissButton={dismissButton}
    />
  );
}

/** Said at the top of the page, in place of the form. */
export function DecisionNotice({ outcome }: { outcome: DecisionOutcome }) {
  switch (outcome.kind) {
    case 'confirmed':
      return <SavedNotice>ยืนยันเหตุการณ์ “{outcome.confirmation.name}” แล้ว</SavedNotice>;
    case 'dismissed':
      return <SavedNotice>บันทึกว่าไม่ยืนยันข้อเสนอนี้แล้ว</SavedNotice>;
    case 'overtaken':
      return (
        <FailureMessage
          tone="critical"
          what="ข้อเสนอนี้ตัดสินไปก่อนแล้ว"
          details={['สิ่งที่เพิ่งกดจึงไม่ได้บันทึก หน้านี้แสดงผลล่าสุดแล้ว']}
        />
      );
    case 'unanswered':
      return (
        <FailureMessage
          tone="ink"
          what="ไม่ได้รับคำตอบตอนบันทึก"
          details={['ข้อเสนอนี้ตัดสินแล้ว หน้านี้แสดงผลล่าสุดแล้ว']}
        />
      );
  }
}
