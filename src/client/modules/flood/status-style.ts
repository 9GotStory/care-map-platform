import type { EvacuationStatus } from '@shared/schemas/evacuation-status';

/** Awaiting and evacuated have a colour of their own; the others are in ink, never red. */
export const STATUS_COLOUR: Record<EvacuationStatus, string> = {
  not_contacted: 'text-ink',
  awaiting: 'text-flood',
  evacuated: 'text-ok',
  staying_in_place: 'text-ink',
  unreachable: 'text-ink',
};

/** DESIGN.md's message-saved: Saved Wash, an Evacuated Green outline, Saved Ink. */
export const savedStatusClass =
  'rounded-[8px] border-[1.5px] border-ok bg-ok-tint px-3 py-2.5 text-sm text-pretty text-ok-ink';
