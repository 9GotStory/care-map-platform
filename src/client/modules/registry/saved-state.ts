/** What was just saved, as the page that saved it hands it to the person page. */
export type Saved =
  | {
      kind:
        | 'registered'
        | 'relocated'
        | 'assessed'
        | 'caregiverAdded'
        | 'deathReported'
        | 'deathConfirmed'
        | 'deathCorrected'
        | 'movedOut'
        | 'setInactive'
        | 'markedInError'
        | 'careEnded'
        | 'errorReversed'
        | 'returnedToActive';
    }
  | { kind: 'dwellingCorrected'; residents: number };

/** The navigation state that carries it: said once, and never kept in history. */
export const savedState = (saved: Saved) => ({ saved });

export const savedIn = (state: unknown): Saved | null =>
  (state as { saved?: Saved } | null)?.saved ?? null;
