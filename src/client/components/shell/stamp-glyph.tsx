import type { ReactNode } from 'react';

/** The forms a stamp is told by before any colour (DESIGN.md, The Stamp Before Colour Rule). */
const FORM = {
  // A dotted empty box.
  dotted_box: (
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
  dashed_ring: <circle cx="8" cy="8" r="6.5" strokeDasharray="3 2.4" strokeLinecap="butt" />,
  // A ring with a check.
  checked_ring: (
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M5 8.2l2 2 4-4.2" />
    </>
  ),
  // A ring half solid, half dashed, with a short tick.
  half_ring: (
    <>
      <path d="M8 1.5a6.5 6.5 0 0 0 0 13" />
      <path d="M8 1.5a6.5 6.5 0 0 1 0 13" strokeDasharray="2.4 2.2" strokeLinecap="butt" />
      <path d="M8 5v3.5" />
    </>
  ),
  // A struck ring.
  struck_ring: (
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M3.5 12.5l9-9" />
    </>
  ),
} satisfies Record<string, ReactNode>;
export type StampForm = keyof typeof FORM;

/** One drawing of each form, whichever Module's stamp it stands in; its colour is the stamp's. */
export function StampGlyph({ form, className = '' }: { form: StampForm; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-4 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {FORM[form]}
    </svg>
  );
}
