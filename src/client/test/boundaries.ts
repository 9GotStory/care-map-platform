/** The self-hosted boundaries a map is drawn on, as the tests fake them. Synthetic Data only (ADR-0018). */
export const BOUNDARIES = '/api/modules/registry/boundaries';

/** One square subdistrict in open sea, 0.1 degrees a side. */
export const SUBDISTRICTS = [
  {
    code: '990101',
    name: 'สมมติหนึ่ง',
    boundary: [
      [
        [
          [0, 0],
          [0.1, 0],
          [0.1, 0.1],
          [0, 0.1],
          [0, 0],
        ],
      ],
    ],
  },
];
