import type { Rule } from '../harness.ts';

/** The class alone: not the `--text-secondary` token, nor a longer class such as `text-secondary-foreground`. */
const BARE_CLASS = /(?<![\w-])text-secondary(?![\w-])/;

const CLIENT = 'src/client/';
/** The shadcn primitives, which mean shadcn's own `secondary` colour. */
const PRIMITIVES = 'src/client/components/ui/';

const isChecked = (path: string) => path.startsWith(CLIENT) && !path.startsWith(PRIMITIVES);

/**
 * Of DESIGN.md's type sizes, Secondary (14px) alone shares its name with a colour, shadcn's
 * `secondary`. Tailwind writes `text-secondary` as that colour and sets no size, so the size is
 * written `text-(length:--text-secondary)` (ADR-0027). Text-based, as Tailwind is: it reads every
 * word of a file, a comment's included.
 */
export const sizeIsNotWrittenAsTheSecondaryColour: Rule = {
  id: 'DEC-027',
  adr: '0027',
  description:
    'Client code outside the shadcn primitives does not write the bare text-secondary class, which is the secondary colour and never the Secondary size.',
  check(project) {
    return project.paths
      .filter((path) => isChecked(path) && BARE_CLASS.test(project.read(path)))
      .map((path) => ({
        path,
        message:
          'uses the bare text-secondary class, which is the secondary colour and sets no size; write text-(length:--text-secondary) for the 14px size',
      }));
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
