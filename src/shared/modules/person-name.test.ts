import { describe, expect, it } from 'vitest';
import { nameSortKey } from './person-name';

/** Synthetic names only (ADR-0018). Every expected order is written out, as a Thai dictionary has it. */

interface Named {
  givenName: string;
  familyName?: string;
}

/** The names in the order D1 puts their keys: by code point. */
const inOrder = (names: readonly Named[]) =>
  names
    .map((name) => ({ name, key: nameSortKey(name) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ name }) => [name.givenName, name.familyName].filter(Boolean).join(' '));

const given = (...names: string[]) => names.map((givenName) => ({ givenName }));

describe('the order of Person Names (9GotStory/care-map#110)', () => {
  it('compares a leading vowel after the consonant it precedes', () => {
    expect(inOrder(given('สมศรี', 'ไพร', 'ขวัญ', 'แก้ว', 'เกศ', 'กมล'))).toEqual([
      'กมล',
      'เกศ',
      'แก้ว',
      'ขวัญ',
      'ไพร',
      'สมศรี',
    ]);
  });

  it('lets a tone mark decide only between names whose letters are the same', () => {
    expect(inOrder(given('ป้าน', 'ปาน', 'ก้อน', 'กอบ', 'ปาย', 'ป่าน'))).toEqual([
      'ก้อน',
      'กอบ',
      'ปาน',
      'ป่าน',
      'ป้าน',
      'ปาย',
    ]);
  });

  it('goes by the whole given name, then by the family name, one with none recorded first', () => {
    expect(
      inOrder([
        { givenName: 'แก้ว', familyName: 'กมล' },
        { givenName: 'บัวลอย', familyName: 'กมล' },
        { givenName: 'บัว', familyName: 'เสมอ' },
        { givenName: 'บัว', familyName: 'หอม' },
        { givenName: 'บัว' },
        { givenName: 'บัว', familyName: 'เกตุ' },
        { givenName: 'แกว', familyName: 'หอม' },
      ]),
    ).toEqual(['แกว หอม', 'แก้ว กมล', 'บัว', 'บัว เกตุ', 'บัว เสมอ', 'บัว หอม', 'บัวลอย กมล']);
  });

  it('puts a vowel typed in two pieces where the one it looks like stands', () => {
    // แ typed as two เ, and ำ typed as its circle and า.
    expect(inOrder(given('แก้ว', 'เเกม', 'เกศ', 'คำ', 'ค\u0e4dาแก้ว', 'คาน'))).toEqual([
      'เกศ',
      'เเกม',
      'แก้ว',
      'คาน',
      'คำ',
      'ค\u0e4dาแก้ว',
    ]);
  });
});
