import type { EvacuationStatus } from '@shared/schemas/evacuation-status';

/** Awaiting and evacuated have a colour of their own; the others are in ink, never red. */
export const STATUS_COLOUR: Record<EvacuationStatus, string> = {
  not_contacted: 'text-ink',
  awaiting: 'text-flood',
  evacuated: 'text-ok',
  staying_in_place: 'text-ink',
  unreachable: 'text-ink',
};

/** DESIGN.md's status option: a 46px row, with a River Blue outline and wash once chosen. */
export const optionClass = (invalid: boolean) =>
  `flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 text-control font-semibold has-checked:border-flood has-checked:bg-flood-tint has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood ${
    invalid ? 'border-crit' : 'border-line hover:border-mute'
  }`;
export const radioClass = 'size-[18px] shrink-0 accent-flood outline-none';
