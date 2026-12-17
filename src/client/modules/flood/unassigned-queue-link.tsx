import { UNASSIGNED_QUEUE_PATH } from '@shared/modules/registry';
import { Link } from 'react-router';
import { linkClass } from '@/components/shell/form-controls';

/** Leads to the queue where the Unassigned are given a unit (Spec #2 story 38). */
export function UnassignedQueueLink({ children }: { children: string }) {
  return (
    <Link
      to={UNASSIGNED_QUEUE_PATH}
      className={`inline-flex min-h-11 items-center lg:min-h-0 ${linkClass}`}
    >
      {children}
    </Link>
  );
}
