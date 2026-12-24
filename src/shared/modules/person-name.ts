import type { NameTitle } from '../schemas/person';

/** A Person Name as it is recorded (GLOSSARY): a part that is not known is left out. */
export interface PersonName {
  nameTitle?: NameTitle;
  givenName: string;
  familyName?: string;
}

/** How each Name Title is written. */
export const NAME_TITLE_TEXT: Record<NameTitle, string> = {
  nai: 'นาย',
  nang: 'นาง',
  nangsao: 'นางสาว',
  dekchai: 'เด็กชาย',
  dekying: 'เด็กหญิง',
};

/** The name as it is shown, with one space between the parts there are. */
export const fullNameOf = ({ nameTitle, givenName, familyName }: PersonName): string =>
  [nameTitle && NAME_TITLE_TEXT[nameTitle], givenName, familyName].filter(Boolean).join(' ');

/** How each Name Title may be typed: either dot of a short form may be left out, if something ends it. */
const TITLE_TYPED: readonly (readonly [NameTitle, RegExp])[] = [
  // Before นาง, which it begins with.
  ['nangsao', /^(?:นางสาว|น\.?\s?ส(?:\.|\s))\s*/],
  ['nang', /^นาง\s*/],
  ['nai', /^นาย\s*/],
  ['dekchai', /^(?:เด็กชาย|ด\.?\s?ช(?:\.|\s))\s*/],
  ['dekying', /^(?:เด็กหญิง|ด\.?\s?ญ(?:\.|\s))\s*/],
];

/** A vowel sign or mark, which no name begins with: what came before it was no title (นางสาวิตรี). */
const GOES_ON = /^[\u0e30-\u0e3a\u0e47-\u0e4e]/;

/**
 * The Name Title a name typed in one piece seems to begin with, and what follows it. A guess: a
 * given name may begin as a title does (นางนวล). It is never used to record a name unseen.
 */
export function titleTyped(typed: string): { nameTitle?: NameTitle; untitled: string } {
  const name = typed.trim();
  for (const [nameTitle, written] of TITLE_TYPED) {
    const untitled = name.replace(written, '');
    if (untitled === name || GOES_ON.test(untitled)) continue;
    // With nothing after it, it may be the name, and is no shorter title either.
    return untitled === '' ? { untitled: name } : { nameTitle, untitled };
  }
  return { untitled: name };
}

/** A word with each vowel typed the one way (แ is not two เ), and without what is typed unseen. */
export const typedOneWay = (word: string) =>
  word
    .normalize('NFC')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33')
    .replaceAll('\u0e40\u0e40', '\u0e41');

/** A leading vowel (เ แ โ ใ ไ) and the consonant it is written before. */
const LEADING_VOWEL = /([\u0e40-\u0e44])([\u0e01-\u0e2e])/g;

/** What is written over or under a letter and is no letter itself: ฺ ็ ่ ้ ๊ ๋ ์ ํ ๎. */
const MARK = /[\u0e3a\u0e47-\u0e4e]/;

/** A part as a dictionary compares it: its letters first, and only then its marks. */
function dictionaryKey(part: string): string {
  let letters = '';
  let marks = '';
  for (const char of typedOneWay(part).replace(LEADING_VOWEL, '$2$1')) {
    if (MARK.test(char)) {
      marks += char;
    } else {
      letters += char;
      // Holds the letter's place, below every mark, so that marks are compared where they stand.
      marks += '0';
    }
  }
  return `${letters}\t${marks}`;
}

/**
 * Where a Person Name stands among others, in Thai dictionary order: by given name, then by
 * family name, and never by Name Title. It is kept with the name because D1 has no Thai
 * collation, and compares by code point. A tab ends each part: it sorts below anything in one.
 */
export function nameSortKey({ givenName, familyName }: Omit<PersonName, 'nameTitle'>): string {
  return [givenName, familyName ?? ''].map(dictionaryKey).join('\t');
}
