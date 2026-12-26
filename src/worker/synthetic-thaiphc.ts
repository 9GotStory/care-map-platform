import { Hono } from 'hono';
import { renewThaiPhcCopy } from './repositories/thaiphc-copy-repository';
import type { AppEnv } from './sign-in';
import { readThaiPhc, type ThaiPhc } from './thaiphc';

/** [number in the district, name, its villages: each with its name and the number of its unit] */
const SUBDISTRICTS: [string, string, [string, number | null][]][] = [
  [
    '01',
    'สมมติหนึ่ง',
    [
      ['บ้านทดสอบเหนือ', 1],
      ['บ้านทดสอบใต้', 1],
      ['บ้านทดสอบกลาง', 2],
    ],
  ],
  [
    '02',
    'สมมติสอง',
    [
      ['บ้านสมมติตะวันออก', 3],
      ['บ้านสมมติตะวันตก', 3],
      ['บ้านไม่มีหน่วยดูแล', null],
    ],
  ],
];

/** Every code carries the name by which scripts/check-local-only-code.mjs finds it in a build. */
const unitCode = (number: number) => `synthetic-source-${number}`;

const UNITS: [number, string, string][] = [
  [1, 'รพ.สต.สมมติหนึ่ง', 'โรงพยาบาลส่งเสริมสุขภาพตำบล'],
  [2, 'สสช.สมมติสอง', 'สถานบริการสาธารณสุขชุมชน'],
  [3, 'รพ.สต.สมมติสาม', 'โรงพยาบาลส่งเสริมสุขภาพตำบล'],
  [4, 'รพ.สมมติ', 'โรงพยาบาลชุมชน'],
  [5, 'สสอ.สมมติ', 'สำนักงานสาธารณสุขอำเภอ'],
];

/** Stands in for ThaiPHC on a developer's machine: a made-up district, whichever is asked for. */
export const syntheticThaiPhc: ThaiPhc = {
  subdistricts: async (districtCode) => ({
    items: SUBDISTRICTS.map(([number, name]) => ({ code: districtCode + number, name_th: name })),
  }),
  villages: async (districtCode) => ({
    items: SUBDISTRICTS.flatMap(([subdistrict, , villages]) =>
      villages.map(([name, unit], index) => ({
        code: `${districtCode}${subdistrict}00${index + 1}`,
        subdistrict_code: districtCode + subdistrict,
        village_no: index + 1,
        name_th: name,
        health_service_code: unit === null ? null : unitCode(unit),
      })),
    ),
  }),
  healthServices: async () => ({
    items: UNITS.map(([number, name, type]) => ({
      health_service_code: unitCode(number),
      legacy_5digit_code: `0000${number}`,
      legacy_9digit_code: `000000${number}00`,
      health_service_name_th: name,
      health_service_type: { name_th: type },
    })),
  }),
};

/**
 * How a developer or a test starts a Source Update. Only `index.local.ts` and the tests use it, so
 * no deployed build holds it.
 */
export function sourceUpdateRoutes(thaiPhc: ThaiPhc) {
  return new Hono<AppEnv>().post('/synthetic-source/update', async (c) => {
    const copy = await readThaiPhc(thaiPhc, c.env.DISTRICT_CODE);
    return c.json({ changes: await renewThaiPhcCopy(c.env.DB, copy) });
  });
}
