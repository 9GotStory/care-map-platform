import { titleTyped, typedOneWay } from '@shared/modules/person-name';

/**
 * How alike two Thai names are (Product Owner, 2026-12-16; fixed by the tests over
 * synthetic names). A name recorded before it had parts (#110) is one piece, and so is one typed
 * into a search, so the parts of every name are read from the whole of it here.
 */

/** A name's parts, folded for comparing. The family name is empty when none is recorded. */
interface NameParts {
  given: string;
  family: string;
  /** Every word of it, as it was written. */
  words: string[];
}

/** The four tone marks, which no name is told apart by here. */
const TONE_MARKS = /[\u0e48-\u0e4b]/g;

/** A word as it is compared: without tone marks, and each vowel typed the one way. */
const fold = (word: string) => typedOneWay(word).replace(TONE_MARKS, '').toLowerCase();

function partsOf(name: string): NameParts {
  const words = name.split(/\s+/).map(fold);
  const [given = '', ...family] = words;
  return { given, family: family.join(''), words };
}

/**
 * The ways to read a name: without its Name Title, and as written, since a given name may
 * begin as a title does (นางนวล).
 */
function readingsOf(fullName: string): { untitled: NameParts; written: NameParts } {
  const written = fullName.trim();
  return { untitled: partsOf(titleTyped(written).untitled), written: partsOf(written) };
}

/** How many letters must change to turn one word into the other (Levenshtein). */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row.push(
        Math.min(
          (previous[j] ?? 0) + 1,
          (row[j - 1] ?? 0) + 1,
          (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    }
    previous = row;
  }
  return previous[b.length] ?? 0;
}

/** How many letters two words may differ by, by the longer one's length. */
const allowedChanges = (length: number) => (length <= 3 ? 0 : length <= 7 ? 1 : 2);

const similarWords = (a: string, b: string) =>
  editDistance(a, b) <= allowedChanges(Math.max(a.length, b.length));

/** Both parts are alike. A family name that is not recorded rules nothing out. */
const similarParts = (a: NameParts, b: NameParts) =>
  similarWords(a.given, b.given) &&
  (a.family === '' || b.family === '' || similarWords(a.family, b.family));

/** Whether two Person Names may be one individual's. */
export function similarNames(one: string, other: string): boolean {
  const [a, b] = [readingsOf(one), readingsOf(other)];
  return (
    similarParts(a.untitled, b.untitled) ||
    // A title on one side only may be the other's own first letters; never read so on both.
    similarParts(a.untitled, b.written) ||
    similarParts(a.written, b.untitled)
  );
}

/**
 * Whether a name is the one looked for: every word typed is part of the given or the family
 * name, or is like one of them. A Name Title typed before the name is not looked for.
 */
export function nameAnswers(fullName: string, typed: string): boolean {
  const names = Object.values(readingsOf(fullName)).flatMap(({ given, family }) => [given, family]);
  return Object.values(readingsOf(typed)).some(({ words }) =>
    words.every((word) =>
      names.some((name) => name !== '' && (name.includes(word) || similarWords(name, word))),
    ),
  );
}
