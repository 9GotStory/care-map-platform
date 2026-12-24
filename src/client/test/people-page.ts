/** A page of the people list as the registry answers it (#19). Synthetic Data only (ADR-0018). */

/** Someone with everything recorded that can be. */
export const COMPLETE = {
  handle: 'h-complete',
  fullName: 'นางบัวเรียน สมมุติ',
  nameParts: null,
  age: { years: 82, basis: 'date' },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  subdistrict: { code: '990101', name: 'สมมติหนึ่ง' },
  location: 'verified',
  dependencyLevel: { state: 'assessed', level: 'bed_bound', provisional: true },
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
  incomplete: false,
  reviewDue: false,
  dataQualityReviews: [],
  possibleDuplicate: false,
};

/** Someone about whom nothing more than a name is recorded. */
export const BARE = {
  ...COMPLETE,
  handle: 'h-bare',
  fullName: 'นายแก้ว สมมุติ',
  age: null,
  responsibleUnit: { kind: 'unassigned' },
  village: null,
  subdistrict: null,
  location: 'none',
  dependencyLevel: { state: 'not_assessed' },
  medicalDeviceDependency: { state: 'not_recorded' },
  incomplete: true,
};

const NOBODY = {
  people: 0,
  deviceDependent: 0,
  deviceNotRecorded: 0,
  adlNotAssessed: 0,
  incomplete: 0,
};

/** A page holding these people, of as many as there are unless a test says otherwise. */
export function peoplePage(
  people: readonly object[],
  { counts, ...over }: { counts?: Partial<typeof NOBODY> } & Record<string, unknown> = {},
) {
  const total = counts?.people ?? people.length;
  return {
    people,
    page: 1,
    pageSize: 50,
    total,
    hasMore: total > 50,
    counts: { ...NOBODY, people: total, ...counts },
    leftOut: {},
    reviewScheduled: false,
    ...over,
  };
}
