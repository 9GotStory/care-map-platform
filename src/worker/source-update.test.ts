import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThaiPhc } from './thaiphc';
import { thaiPhcCopy, thaiPhcOf, updateFrom, type MadeUpDistrict } from './test/thaiphc';

const district: MadeUpDistrict = {
  subdistricts: [
    { code: '990101', name: 'สมมติหนึ่ง' },
    { code: '990102', name: 'สมมติสอง' },
  ],
  units: [
    { code: 'U1', five: '00001', nine: '000000100', name: 'รพ.สต.สมมติหนึ่ง' },
    { code: 'U2', five: '00002', nine: '000000200', name: 'รพ.สมมติสอง', type: 'โรงพยาบาลชุมชน' },
  ],
  villages: [
    { code: '990101001', number: 1, name: 'บ้านเหนือ', subdistrict: '990101', unit: 'U1' },
    { code: '990102010', number: 10, name: 'บ้านใต้', subdistrict: '990102', unit: 'U2' },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** The district with its first village covered by this unit, among these units. */
function firstVillageNames(unit: string | null, units = district.units): MadeUpDistrict {
  const [first, ...others] = district.villages;
  return { ...district, units, villages: first ? [{ ...first, unit }, ...others] : [] };
}

describe('A Source Update from ThaiPHC', () => {
  it('copies the subdistricts, the villages, the units with their codes, and who covers each village', async () => {
    const response = await updateFrom(thaiPhcOf(district));

    expect(response.status).toBe(200);
    expect(await thaiPhcCopy()).toEqual({
      subdistricts: [
        { code: '990101', name: 'สมมติหนึ่ง' },
        { code: '990102', name: 'สมมติสอง' },
      ],
      villages: [
        {
          code: '990101001',
          subdistrict_code: '990101',
          village_number: 1,
          name: 'บ้านเหนือ',
          service_unit_code: 'U1',
        },
        {
          code: '990102010',
          subdistrict_code: '990102',
          village_number: 10,
          name: 'บ้านใต้',
          service_unit_code: 'U2',
        },
      ],
      units: [
        {
          code: 'U1',
          five_digit_code: '00001',
          nine_digit_code: '000000100',
          name: 'รพ.สต.สมมติหนึ่ง',
        },
        { code: 'U2', five_digit_code: '00002', nine_digit_code: '000000200', name: 'รพ.สมมติสอง' },
      ],
    });
  });

  it('changes nothing when it runs again and ThaiPHC says the same', async () => {
    await updateFrom(thaiPhcOf(district));
    const before = await thaiPhcCopy();

    const response = await updateFrom(thaiPhcOf(district));

    expect(await response.json()).toEqual({ changes: 0 });
    expect(await thaiPhcCopy()).toEqual(before);
  });

  it('brings what has changed at the source: a name, a unit, what is new and what is gone', async () => {
    await updateFrom(thaiPhcOf(district));

    const response = await updateFrom(
      thaiPhcOf({
        subdistricts: [{ code: '990101', name: 'สมมติใหม่' }],
        units: [
          { code: 'U1', five: '00009', nine: '000000900', name: 'รพ.สต.ชื่อใหม่' },
          { code: 'U3', name: 'สสช.สมมติสาม' },
        ],
        villages: [
          { code: '990101001', number: 2, name: 'บ้านย้าย', subdistrict: '990101', unit: 'U3' },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(await thaiPhcCopy()).toEqual({
      subdistricts: [{ code: '990101', name: 'สมมติใหม่' }],
      villages: [
        {
          code: '990101001',
          subdistrict_code: '990101',
          village_number: 2,
          name: 'บ้านย้าย',
          service_unit_code: 'U3',
        },
      ],
      units: [
        {
          code: 'U1',
          five_digit_code: '00009',
          nine_digit_code: '000000900',
          name: 'รพ.สต.ชื่อใหม่',
        },
        { code: 'U3', five_digit_code: null, nine_digit_code: null, name: 'สสช.สมมติสาม' },
      ],
    });
  });

  const answers = thaiPhcOf(district);
  const office = { code: 'OFFICE', name: 'สสอ.สมมติ', type: 'สำนักงานสาธารณสุขอำเภอ' };

  it.each([
    ['no unit', firstVillageNames(null)],
    ['the District Health Office', firstVillageNames('OFFICE', [...district.units, office])],
    ['a unit ThaiPHC does not list in the district', firstVillageNames('ELSEWHERE')],
  ])('copies a village for which ThaiPHC names %s, and gives it none', async (_, madeUp) => {
    const response = await updateFrom(thaiPhcOf(madeUp));

    expect(response.status).toBe(200);
    const { villages, units } = await thaiPhcCopy();
    expect(villages).toMatchObject([
      { code: '990101001', service_unit_code: null },
      { code: '990102010', service_unit_code: 'U2' },
    ]);
    expect(units).toMatchObject([{ code: 'U1' }, { code: 'U2' }]);
  });

  it.each<[string, ThaiPhc]>([
    ['lists no subdistrict', thaiPhcOf({ ...district, subdistricts: [], villages: [] })],
    ['lists no village', thaiPhcOf({ ...district, villages: [] })],
    ['lists no unit', thaiPhcOf({ ...district, units: [] })],
    ['lists no unit but the District Health Office', thaiPhcOf({ ...district, units: [office] })],
    [
      'lists one code twice',
      thaiPhcOf({ ...district, units: [...district.units, { code: 'U1', name: 'อีกชื่อ' }] }),
    ],
    ...['', null].map((number): [string, ThaiPhc] => [
      `gives a village the number ${JSON.stringify(number)}`,
      {
        ...answers,
        villages: async () => ({
          items: [
            {
              code: '990101001',
              village_no: number,
              name_th: 'บ้านเหนือ',
              subdistrict_code: '990101',
            },
          ],
        }),
      },
    ]),
    [
      'answers with something else',
      { ...answers, villages: async () => ({ message: 'ปิดปรับปรุง' }) },
    ],
    ['does not answer', { ...answers, healthServices: () => Promise.reject(new Error('timeout')) }],
    [
      'lists a subdistrict of another district',
      thaiPhcOf({
        ...district,
        subdistricts: [...district.subdistricts, { code: '980101', name: 'ต่างอำเภอ' }],
      }),
    ],
    [
      'lists a village of a subdistrict it does not list',
      thaiPhcOf({
        ...district,
        villages: [{ code: 'V9', number: 9, name: 'บ้านหลง', subdistrict: '990109' }],
      }),
    ],
  ])('changes nothing when ThaiPHC %s', async (_, thaiPhc) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await updateFrom(thaiPhcOf(district));
    const before = await thaiPhcCopy();

    const response = await updateFrom(thaiPhc);

    expect(response.status).toBe(500);
    expect(await thaiPhcCopy()).toEqual(before);
  });
});
