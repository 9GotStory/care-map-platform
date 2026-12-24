import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { failureCode, hasCode, type FailureCode } from '@/lib/failure-code';
import type { ErrorCode } from '@shared/schemas/error-code';

/**
 * A save that may be pressed again after it got no answer (#22). What only a saved change
 * explains is then no proof that nothing was saved, so `failure` stays the one that got no
 * answer.
 */
export function useRetriedSave<T>({
  save,
  savedAlready,
  onSaved,
  onRefused,
}: {
  save: (input: T) => Promise<unknown>;
  /** The refusals a second try gets when the first one was saved. */
  savedAlready: ReadonlySet<ErrorCode>;
  onSaved: (input: T) => Promise<unknown>;
  onRefused?: ((code: FailureCode) => unknown) | undefined;
}) {
  const [unanswered, setUnanswered] = useState<Error | null>(null);
  const change = useMutation({
    mutationFn: save,
    onSuccess: (_, input) => onSaved(input),
    onError: async (failure) => {
      const code = failureCode(failure);
      if (code === undefined) setUnanswered(failure);
      else await onRefused?.(code);
    },
  });
  const failure =
    unanswered !== null && hasCode(change.error, savedAlready) ? unanswered : change.error;
  return { ...change, failure };
}
