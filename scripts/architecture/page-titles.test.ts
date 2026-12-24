import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A page's title is DESIGN.md's Headline step (9GotStory/care-map#72; ADR-0027). Read from the
 * source, because jsdom computes no Tailwind class: what a browser makes of it is checked there.
 */

const ROOT = new URL('../../', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

/** One step of the type scale, as DESIGN.md's front matter states it. */
function stepOfDesign(step: string) {
  const block = source('DESIGN.md').match(new RegExp(`^  ${step}:\\n((?:    .+\\n)+)`, 'm'))?.[1];
  const value = (name: string) => block?.match(new RegExp(`^    ${name}: "?([^"\\n]+)`, 'm'))?.[1];
  return {
    size: value('fontSize'),
    lineHeight: value('lineHeight'),
    weight: value('fontWeight'),
    tracking: value('letterSpacing'),
  };
}

/** The same step, as the Tailwind theme holds it. */
function stepOfTheme(step: string) {
  const value = (token: string) =>
    source('src/client/index.css').match(new RegExp(`^  --text-${token}: ([^;]+);`, 'm'))?.[1];
  return {
    size: value(step),
    lineHeight: value(`${step}--line-height`),
    weight: value(`${step}--font-weight`),
    tracking: value(`${step}--letter-spacing`),
  };
}

/** Every opening `<h1>` tag of a screen, its attributes in braces whole, an arrow function included. */
const titlesIn = (text: string) =>
  [...text.matchAll(/<h1\b(?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*>/g)].map(([tag]) => tag);

/** The classes that set a size, by Tailwind's names, DESIGN.md's or a value in brackets. */
const SIZE =
  'text-(?:xs|sm|base|lg|\\d*xl|caption|label|secondary|body|control|title|figure|wordmark|headline|\\[|\\()';
const TYPE = new RegExp(`(?<![\\w-])(?:${SIZE}|font-|leading-|tracking-)|\\sstyle=`);

/** Whether a title states any of its type itself; its colour and place are its page's own. */
const isStyledByHand = (tag: string) => !tag.includes('pageTitleClass') || TYPE.test(tag);

describe("a page's title", () => {
  it.each(['headline', 'headline-phone'])("has DESIGN.md's %s step in the theme", (step) => {
    const design = stepOfDesign(step);
    // A step this cannot read must not pass by being as absent from the theme.
    expect(Object.values(design)).not.toContain(undefined);
    expect(stepOfTheme(step)).toEqual(design);
  });

  it('is written once: the phone step, the wider one from sm up, balanced across lines', () => {
    const shared = source('src/client/components/shell/page-style.ts').match(
      /export const pageTitleClass =\s*'([^']+)'/,
    )?.[1];
    expect(shared?.split(' ').sort()).toEqual([
      'sm:text-headline',
      'text-balance',
      'text-headline-phone',
    ]);
  });

  it('takes its type from that one class on every page', () => {
    const pages = globSync('src/client/**/*.tsx', { cwd: ROOT, exclude: ['**/*.test.tsx'] }).sort();
    const titles = pages.flatMap((path) =>
      titlesIn(source(path)).map((title) => ({ path, title })),
    );
    expect(titles).not.toEqual([]);
    expect(titles.filter(({ title }) => isStyledByHand(title))).toEqual([]);
  });

  it.each([
    ['its size, weight and tracking', '<h1 className="text-2xl font-bold tracking-tight">'],
    ['another step of the scale', '<h1 className="text-title">'],
    ['a size beside the class', '<h1 className={`${pageTitleClass} sm:text-[30px]`}>'],
    ['a line height beside the class', '<h1 className={`${pageTitleClass} leading-snug`}>'],
    ['a style of its own', '<h1 className={pageTitleClass} style={{ fontSize: 30 }}>'],
    ['nothing at all', '<h1>'],
  ])('is caught when it states %s', (_case, tag) => {
    expect(titlesIn(`${tag}ก</h1>`).map(isStyledByHand)).toEqual([true]);
  });

  it.each([
    ['a colour', '<h1 className={`${pageTitleClass} text-ink`}>'],
    ['its place in the layout', '<h1 className={`mb-2 min-w-0 break-words ${pageTitleClass}`}>'],
    ['a handler', '<h1 ref={(node) => node?.focus()} className={pageTitleClass}>'],
  ])('may state %s', (_case, tag) => {
    expect(titlesIn(`${tag}ก</h1>`).map(isStyledByHand)).toEqual([false]);
  });
});
