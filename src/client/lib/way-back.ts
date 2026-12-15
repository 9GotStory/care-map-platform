/**
 * The list a person page was opened from, so that its way back leads there and not to the
 * ordinary list (#28). Kept in navigation state, which the browser never sends.
 */
export interface WayBack {
  path: string;
  label: string;
}

export const wayBackState = (wayBack: WayBack) => ({ wayBack });

export function wayBackOf(state: unknown): WayBack | null {
  return (state as { wayBack?: WayBack } | null)?.wayBack ?? null;
}
