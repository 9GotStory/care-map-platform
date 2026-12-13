import type { ReactNode } from 'react';

/** The 2px Focus Blue outline every interactive element shows (DESIGN.md, Buttons: Focus). */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

/** Field, select and textarea chrome from DESIGN.md: 42px, Control Hairline, 8px radius; body type, 16px on a phone. */
export const controlClass = `h-[42px] rounded-lg border border-ctl bg-card px-2.5 text-body-phone text-ink sm:text-body ${focusRing}`;

export const textareaClass = `min-h-[84px] rounded-lg border border-ctl bg-card px-2.5 py-2 text-body-phone text-ink sm:text-body ${focusRing}`;

/** DESIGN.md's button: 38px (44px on a phone), control type; disabled is Card with Faint text, not a fade. */
const buttonClass = `h-11 rounded-lg px-[14px] text-control font-semibold sm:h-[38px] disabled:cursor-not-allowed disabled:border disabled:border-rule disabled:bg-card disabled:text-faint ${focusRing}`;

export const primaryButtonClass = `${buttonClass} bg-flood text-white enabled:hover:bg-flood-deep`;

/**
 * The registry's primary action takes its cover colour, Registry Booklet Green (Cover
 * Colour Rule). DESIGN.md has no registry hover shade yet (#106), so hover underlines.
 */
export const registryPrimaryButtonClass = `${buttonClass} bg-registry text-white enabled:hover:underline enabled:hover:underline-offset-4`;

export const secondaryButtonClass = `${buttonClass} border border-ctl bg-card text-ink enabled:hover:bg-soft`;

export const linkClass =
  'rounded-[4px] font-semibold text-flood hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

/** DESIGN.md's save-failure form: Critical Wash, a 1.5px red outline and Critical Ink. */
export function FailureAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="max-w-xl rounded-lg border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink"
    >
      {children}
    </p>
  );
}
