import { focusRing, linkClass } from './form-controls';

/** A small text link that is still a 44px target on a phone: back links, section actions. */
export const smallLinkClass = `${linkClass} inline-flex min-h-11 items-center text-sm sm:min-h-0`;

/** A page's title, DESIGN.md's Headline: every `<h1>` takes its type from here and adds none. */
export const pageTitleClass = 'text-headline-phone text-balance sm:text-headline';

/** A Title that is given focus, and goes to the top of the page, when something leads to it. */
export const reachedTitleClass = `scroll-mt-4 rounded-[4px] text-title font-bold ${focusRing}`;

/** The quiet heading of one group of facts inside a person page section. */
export const subheadingClass = 'text-label font-semibold text-mute';
