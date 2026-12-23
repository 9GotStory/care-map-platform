import type { Rule, RuleViolation } from '../harness.ts';

const WRITE_INSTEAD = 'write text-(length:--text-secondary) for the 14px size';

/** The ways the Secondary size is written that Tailwind reads as a colour. */
const READ_AS_A_COLOUR: ReadonlyArray<[pattern: RegExp, what: string]> = [
  // The class alone: not the `--text-secondary` token, nor a longer class such as `text-secondary-foreground`.
  [
    /(?<![\w-])text-secondary(?![\w-])/,
    `uses the bare text-secondary class, which is the secondary colour and sets no size; ${WRITE_INSTEAD}`,
  ],
  // The token in brackets, round or square, where nothing says it is a length.
  [
    /(?<![\w-])text-[([](?!length:)[^)\]\s]*--text-secondary/,
    `reads the --text-secondary token with no length: before it, which sets a colour and no size; ${WRITE_INSTEAD}`,
  ],
];

const CLIENT = 'src/client/';
/** The page the client is served in, whose own markup carries classes too. */
const PAGE = 'index.html';
/** The shadcn primitives, which mean shadcn's own `secondary` colour. */
const PRIMITIVES = 'src/client/components/ui/';

/** A test styles nothing a user sees, and names a class to say whether it is there. */
const TEST = /\.test\.tsx?$|^src\/client\/test\//;

const isChecked = (path: string) =>
  path === PAGE || (path.startsWith(CLIENT) && !path.startsWith(PRIMITIVES) && !TEST.test(path));

/**
 * Of DESIGN.md's type sizes, Secondary (14px) alone shares its name with a colour, shadcn's
 * `secondary`. Tailwind writes `text-secondary` as that colour and sets no size, and reads the
 * token in brackets as a colour too unless told it is a length, so the size is written
 * `text-(length:--text-secondary)` (ADR-0027). Text-based, as Tailwind is: it reads every word of
 * a file, a comment's included.
 */
export const sizeIsNotWrittenAsTheSecondaryColour: Rule = {
  id: 'DEC-027',
  adr: '0027',
  description:
    'Client code outside the shadcn primitives does not write the Secondary size as the bare text-secondary class, nor as its token with no length before it: Tailwind reads both as a colour.',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths.filter(isChecked)) {
      const text = project.read(path);
      for (const [pattern, what] of READ_AS_A_COLOUR) {
        if (pattern.test(text)) violations.push({ path, message: what });
      }
    }
    return violations;
  },
  examples: {
    valid: {
      'src/client/a.tsx':
        'export const A = () => <p className="text-(length:--text-secondary)">a</p>;\n',
    },
    violation: {
      'src/client/a.tsx': 'export const A = () => <p className="text-secondary">a</p>;\n',
    },
  },
};
