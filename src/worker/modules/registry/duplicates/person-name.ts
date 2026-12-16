/**
 * How alike two Thai names are (Product Owner, 2026-12-16; fixed by the tests over
 * synthetic names). Names are one field until Name Title, given name and family name are
 * recorded apart (9GotStory/care-map#110), so the parts are read from it here.
 */

/** A name's parts, folded for comparing. The family name is empty when none is recorded. */
interface NameParts {
  given: string;
  family: string;
  /** Every word of it, as it was written. */
  words: string[];
}

/**
 * The general Name Titles (GLOSSARY), the longest first, and their short forms: either dot
 * may be left out (นส. น.ส), as long as something ends them.
 */
const NAME_TITLE = /^(?:นางสาว|เด็กชาย|เด็กหญิง|นาย|นาง|(?:น\.?\s?ส|ด\.?\s?[ชญ])(?:\.|\s))\s*/;

/** The four tone marks, which no name is told apart by here, and what is typed unseen. */
const MARKS = /[\u0e48-\u0e4b\u200b-\u200d\ufeff]/g;

/** A word as it is compared: without tone marks, and each vowel typed the one way. */
const fold = (word: string) =>
  word
    .normalize('NFC')
    .replace(MARKS, '')
    .replaceAll('\u0e4d\u0e32', '\u0e33')
    .replaceAll('\u0e40\u0e40', '\u0e41')
    .toLowerCase();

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
  const untitled = written.replace(NAME_TITLE, '');
  return { untitled: partsOf(untitled || written), written: partsOf(written) };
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
