import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import type { ReactNode } from 'react';
import { STATUS_COLOUR } from './status-style';

/** The form each status is told by before any colour (DESIGN.md, The Stamp Before Colour Rule). */
const FORM: Record<EvacuationStatus, ReactNode> = {
  // A dotted empty box.
  not_contacted: (
    <rect
      x="1.8"
      y="1.8"
      width="12.4"
      height="12.4"
      rx="1.5"
      strokeWidth="1.7"
      strokeDasharray="0.1 2.6"
    />
  ),
  // A dashed ring, whose dashes a round cap would close.
  awaiting: <circle cx="8" cy="8" r="6.5" strokeDasharray="3 2.4" strokeLinecap="butt" />,
  // A ring with a check.
  evacuated: (
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M5 8.2l2 2 4-4.2" />
    </>
  ),
  // A ring half solid, half dashed, with a short tick.
  staying_in_place: (
    <>
      <path d="M8 1.5a6.5 6.5 0 0 0 0 13" />
      <path d="M8 1.5a6.5 6.5 0 0 1 0 13" strokeDasharray="2.4 2.2" strokeLinecap="butt" />
      <path d="M8 5v3.5" />
    </>
  ),
  // A struck ring.
  unreachable: (
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M3.5 12.5l9-9" />
    </>
  ),
};

/** A status's glyph: the same in the stamp and in the update panel's options. */
export function StatusGlyph({ status }: { status: EvacuationStatus }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-4 shrink-0 ${STATUS_COLOUR[status]}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {FORM[status]}
    </svg>
  );
}
