import { DatedAction as Action, type DatedActionProps } from '@/components/shell/dated-action';
import { usePersonReread } from './people-queries';

/** A dated operation on one Person's registry facts (#16): their page is read again once saved. */
export function DatedAction<T = undefined>({
  handle,
  ...action
}: Omit<DatedActionProps<T>, 'onSaved'> & { handle: string }) {
  return <Action {...action} onSaved={usePersonReread(handle)} />;
}
