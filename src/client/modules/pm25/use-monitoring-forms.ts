import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { RefusalReasons } from '@/lib/failure-code';
import { monitoringQueryOptions, type Monitoring } from './monitoring-queries';

/** A form the section offers: start, end the enrolment entered at this time, issue equipment, or record one item's return. */
export type Offer = 'start' | `end ${string}` | 'issue' | `return ${string}`;

/** What the section offers to do about the enrolment, if anything. */
const enrollmentOfferOf = ({ enrollment, enrolling }: Monitoring): Offer | null => {
  if (enrollment) return `end ${enrollment.started.enteredAt}`;
  return enrolling.open ? 'start' : null;
};

/** Whether the section still offers this form. */
export const isOffered = (offer: Offer, monitoring: Monitoring) =>
  offer === enrollmentOfferOf(monitoring) ||
  (offer === 'issue' && monitoring.equipment.issuing.open) ||
  monitoring.equipment.out.some(({ mark }) => offer === `return ${mark}`);

/** What a saved form is said to have done, and from what day. */
interface Said {
  what: string;
  /** Read from the section where it gives the day, once it has been read again. */
  when: string | ((monitoring: Monitoring) => string | undefined);
}

/** What became of the form last opened from the section. */
export type Outcome =
  | { kind: 'open'; offer: Offer }
  | { kind: 'failed'; offer: Offer; failure: unknown; reasons: RefusalReasons }
  | ({ kind: 'saved'; /** When it was saved. */ at: number } & Said);

/** What follows a form of the section: its save or failure, told once, and the section read again. */
export function useMonitoringForms(handle: string) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const reread = () => queryClient.invalidateQueries(monitoringQueryOptions(handle));
  const after = <Saved extends unknown[]>(
    offer: Offer,
    reasons: RefusalReasons,
    said: (...saved: Saved) => Said,
  ) => ({
    reasons,
    onOpen: () => setOutcome({ kind: 'open', offer }),
    // What was saved is still to be said once the form has closed; a failure went with its form.
    onClose: () => setOutcome((last) => (last?.kind === 'saved' ? last : null)),
    onSaved: async (...saved: Saved) => {
      const at = Date.now();
      setOutcome(null);
      await reread();
      setOutcome({ kind: 'saved', at, ...said(...saved) });
    },
    onFailed: (failure: unknown) => {
      setOutcome({ kind: 'failed', offer, failure, reasons });
      // A colleague may have acted first, or this save may have happened after all.
      void reread();
    },
  });
  return { outcome, after };
}

/** What follows a form the section offers, as `useMonitoringForms` gives it. */
export type AfterForm = ReturnType<typeof useMonitoringForms>['after'];
