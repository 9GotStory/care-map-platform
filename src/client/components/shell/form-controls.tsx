/** The 2px Focus Blue outline every interactive element shows (DESIGN.md, Buttons: Focus). */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';

/** Field, select and textarea chrome from DESIGN.md: 42px, Control Hairline, 8px radius; body type, 16px on a phone. */
export const controlClass = `h-[42px] rounded-lg border border-ctl bg-card px-2.5 text-body-phone text-ink sm:text-body ${focusRing}`;

export const textareaClass = `min-h-[84px] rounded-lg border border-ctl bg-card px-2.5 py-2 text-body-phone text-ink sm:text-body ${focusRing}`;

/** DESIGN.md's button: 38px (44px on a phone), control type; disabled is Card with Faint text, not a fade. */
const buttonClass = `h-11 rounded-lg px-[14px] text-control font-semibold sm:h-[38px] disabled:cursor-not-allowed disabled:border disabled:border-rule disabled:bg-card disabled:text-faint ${focusRing}`;

// A transparent border, so the disabled and saving looks (which draw one) change colour, not width.
export const primaryButtonClass = `${buttonClass} border border-transparent bg-flood text-white enabled:hover:bg-flood-deep`;

/**
 * The registry's primary action takes its cover colour, Registry Booklet Green (Cover
 * Colour Rule). DESIGN.md has no registry hover shade yet (#106), so hover underlines.
 */
export const registryPrimaryButtonClass = `${buttonClass} border border-transparent bg-registry text-white enabled:hover:underline enabled:hover:underline-offset-4`;

/** The PM2.5 Module's primary action, in its cover colour, Haze Ochre; hover as the registry's. */
export const pm25PrimaryButtonClass = `${buttonClass} border border-transparent bg-haze text-white enabled:hover:underline enabled:hover:underline-offset-4`;

/**
 * A Module's cover colour on a screen that more than one Module shows (Cover Colour Rule):
 * its primary action, and what is chosen within it.
 */
export interface ModuleCover {
  primaryButton: string;
  /** Goes on the element around the screen. */
  chosen: string;
}
export const registryCover: ModuleCover = {
  primaryButton: registryPrimaryButtonClass,
  chosen: '[--color-module:var(--color-registry)] [--color-module-tint:var(--color-ok-tint)]',
};
export const floodCover: ModuleCover = {
  primaryButton: primaryButtonClass,
  chosen: '[--color-module:var(--color-flood)] [--color-module-tint:var(--color-flood-tint)]',
};
export const pm25Cover: ModuleCover = {
  primaryButton: pm25PrimaryButtonClass,
  chosen: '[--color-module:var(--color-haze)] [--color-module-tint:var(--color-haze-tint)]',
};

export const secondaryButtonClass = `${buttonClass} border border-ctl bg-card text-ink enabled:hover:bg-soft`;

/**
 * An irreversible action (DESIGN.md, Buttons): outlined in ink, never filled at rest and never
 * red; it fills with ink on hover or focus.
 */
export const irreversibleButtonClass = `${buttonClass} border-[1.5px] border-ink bg-card text-ink enabled:hover:bg-ink enabled:hover:text-white enabled:focus-visible:bg-ink enabled:focus-visible:text-white`;

/** A few choices of which one is always pressed (DESIGN.md, the List / Map toggle). */
export const segmentedClass =
  'inline-flex rounded-lg border border-ctl bg-card p-0.5 max-sm:w-full';

/** One of them; pressed, it takes the Module's cover colour from an `aria-pressed:bg-` class beside this. */
export const segmentClass = `h-11 rounded-[4px] px-3.5 text-control font-semibold text-ink hover:bg-soft aria-pressed:text-white max-sm:flex-1 sm:h-8 ${focusRing}`;

/** A checkbox; its tick takes the Module's cover colour from an `accent-` class beside this. */
export const checkboxClass =
  'size-5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood disabled:cursor-not-allowed';

export const linkClass =
  'rounded-[4px] font-semibold text-flood hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood';
