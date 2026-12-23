import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { sizeIsNotWrittenAsTheSecondaryColour } from './dec-027.ts';

function violationsFor(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [sizeIsNotWrittenAsTheSecondaryColour],
    exceptions: [],
    today: '2026-12-23',
  }).violations;
}

const SCREEN = 'src/client/features/modules/module-activation-page.tsx';

describe('DEC-027: the bare text-secondary class is not written in client code', () => {
  it('catches the bare class on a screen, and names the file', () => {
    const source = 'export const Saved = () => <p className="text-secondary text-ok-ink">ok</p>;\n';
    expect(violationsFor({ [SCREEN]: source })).toEqual([
      {
        ruleId: 'DEC-027',
        path: SCREEN,
        message:
          'uses the bare text-secondary class, which is the secondary colour and sets no size; write text-(length:--text-secondary) for the 14px size',
      },
    ]);
  });

  it('allows the size written in the explicit length form, and the token it reads', () => {
    expect(
      violationsFor({
        [SCREEN]:
          'export const Saved = () => <p className="text-label sm:text-(length:--text-secondary)">ok</p>;\n',
        'src/client/index.css': '@theme {\n  --text-secondary: 14px;\n}\n',
      }),
    ).toEqual([]);
  });

  it("allows shadcn's other colour classes, which only begin with the same word", () => {
    const source =
      'export const Chip = () => <b className="bg-secondary text-secondary-foreground">a</b>;\n';
    expect(violationsFor({ 'src/client/components/shell/chip.tsx': source })).toEqual([]);
  });

  it("leaves the shadcn primitives alone, which mean shadcn's own colour", () => {
    const source = "export const link = cva('text-secondary underline');\n";
    expect(violationsFor({ 'src/client/components/ui/link.tsx': source })).toEqual([]);
  });

  it.each([
    ['behind a variant', 'src/client/a.tsx', '<p className="text-label sm:text-secondary">a</p>'],
    ['with a line height', 'src/client/a.tsx', '<p className="text-secondary/6">a</p>'],
    ['marked important', 'src/client/a.tsx', '<p className="text-secondary!">a</p>'],
    ['in a joined list of classes', 'src/client/a.ts', "cn('font-medium', on && 'text-secondary')"],
    ['applied in a stylesheet', 'src/client/index.css', '.note {\n  @apply text-secondary;\n}'],
  ])('catches the bare class %s', (_case, path, source) => {
    expect(violationsFor({ [path]: source }).map((violation) => violation.path)).toEqual([path]);
  });

  it('reads client code only', () => {
    expect(
      violationsFor({
        'docs/agents/ticket-order.md': 'the bare `text-secondary` class\n',
        'scripts/architecture/rules/example.ts': "const CLASS = 'text-secondary';\n",
      }),
    ).toEqual([]);
  });
});
