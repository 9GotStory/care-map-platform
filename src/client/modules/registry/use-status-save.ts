import { useNavigate } from 'react-router';
import type { FailureCode } from '@/lib/failure-code';
import type { ErrorCode } from '@shared/schemas/error-code';
import { usePersonReread } from './people-queries';
import { savedState, type Saved } from './saved-state';
import { useRetriedSave } from './use-retried-save';

/** What a change is told when the status changed already, perhaps by its own first try. */
const SAVED_ALREADY: ReadonlySet<ErrorCode> = new Set([
  'PERSON_NOT_ACTIVE',
  'ALREADY_ACTIVE',
  'REGISTERED_IN_ERROR',
  'NOT_REGISTERED_IN_ERROR',
  'REGISTRATION_STATUS_CHANGED',
]);

/**
 * Saving a change of Registration Status, then back to the person page with what was saved
 * (#22).
 */
export function useStatusSave<T>(
  handle: string,
  {
    save,
    saved,
    onRefused,
  }: {
    save: (input: T) => Promise<unknown>;
    saved: Saved;
    onRefused?: (code: FailureCode) => unknown;
  },
) {
  const navigate = useNavigate();
  const reread = usePersonReread(handle);
  return useRetriedSave({
    save,
    savedAlready: SAVED_ALREADY,
    onSaved: async () => {
      // Left first: once read again, this change is no longer offered here.
      void navigate(`/person#${handle}`, { replace: true, state: savedState(saved) });
      await reread();
    },
    onRefused,
  });
}
