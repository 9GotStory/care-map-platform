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

describe("a page's title", () => {
  it.each([
    ['headline', '24px'],
    ['headline-phone', '20px'],
  ])("has DESIGN.md's %s step in the theme", (step, size) => {
    const design = stepOfDesign(step);
    expect(design).toEqual({ size, lineHeight: '1.3', weight: '700', tracking: '-0.01em' });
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
    const titles = globSync('src/client/**/*.tsx', { cwd: ROOT, exclude: ['**/*.test.tsx'] })
      .sort()
      .flatMap((path) =>
        [...source(path).matchAll(/<h1\b[^>]*>/g)].map(([tag]) => ({ path, tag })),
      );
    const byHand = titles.filter(
      ({ tag }) =>
        !tag.includes('pageTitleClass') ||
        /(?<![\w-])(?:font-|leading-|tracking-|text-(?!pretty|left|center|right))/.test(tag),
    );
    expect(titles).not.toEqual([]);
    expect(byHand).toEqual([]);
  });
});
