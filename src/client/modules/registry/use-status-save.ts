import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { failureCode } from '@/lib/failure-code';
import { usePersonReread } from './people-queries';
import { savedState, type Saved } from './saved-state';

/** What a change is told when the status changed already, perhaps by its own first try. */
const SAVED_ALREADY: ReadonlySet<string> = new Set([
  'PERSON_NOT_ACTIVE',
  'ALREADY_ACTIVE',
  'REGISTERED_IN_ERROR',
  'NOT_REGISTERED_IN_ERROR',
  'REGISTRATION_STATUS_CHANGED',
]);

/**
 * Saving a change of Registration Status, then back to the person page with what was saved
 * (#22). Tried again after a save that got no answer, what only a saved change explains is no
 * proof that nothing was saved, so `failure` stays the one that got no answer.
 */
export function useStatusSave<T>(
  handle: string,
  {
    save,
    saved,
    onRefused,
  }: { save: (input: T) => Promise<unknown>; saved: Saved; onRefused?: (code: string) => unknown },
) {
  const navigate = useNavigate();
  const reread = usePersonReread(handle);
  const [unanswered, setUnanswered] = useState<Error | null>(null);
  const change = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      // Left first: once read again, this change is no longer offered here.
      void navigate(`/person#${handle}`, { replace: true, state: savedState(saved) });
      await reread();
    },
    onError: async (failure) => {
      const code = failureCode(failure);
      if (code === undefined) setUnanswered(failure);
      else await onRefused?.(code);
    },
  });
  const failure =
    unanswered !== null && SAVED_ALREADY.has(failureCode(change.error) ?? '')
      ? unanswered
      : change.error;
  return { ...change, failure };
}
