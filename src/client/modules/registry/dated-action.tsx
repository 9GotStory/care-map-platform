import { DatedAction as Action, type DatedActionProps } from '@/components/shell/dated-action';
import { usePersonReread } from './people-queries';
import { useRecordClosed } from './record-closed';

/** A dated operation on one Person's registry facts (#16): their page is read again once saved. Not offered once their record is closed. */
export function DatedAction<T = undefined>({
  handle,
  ...action
}: Omit<DatedActionProps<T>, 'onSaved'> & { handle: string }) {
  const onSaved = usePersonReread(handle);
  if (useRecordClosed()) return null;
  return <Action {...action} onSaved={onSaved} />;
}
