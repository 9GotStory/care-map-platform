import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '@/App';
import { Address } from './address';
import { BOUNDARIES, SUBDISTRICTS } from './boundaries';
import { DISTRICT_HEALTH_OFFICE } from './district-health-office';

/**
 * A PM2.5 Episode's follow-up list with the API faked at the fetch boundary, for the tests of
 * its screens. Synthetic Data only (ADR-0018): positions are in open sea.
 */

export const EPISODE = '/api/modules/pm25/episodes/ep-1';
const LIST = `${EPISODE}/people`;

const me = (role: string) => ({
  user: { userId: 'u-follow-up', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
  activatedModules: ['registry', 'pm25'],
});
export const DHO = me('district_health_office_staff');
export const UNIT = me('service_unit_staff');

export const CONFIRMED = {
  episodeId: 'ep-1',
  status: 'confirmed',
  name: 'ฝุ่นสมมติ ธันวาคม',
  area: 'ต.สมมติหนึ่ง, ต.สมมติสอง',
  subdistrictCodes: ['990101', '990102'],
  proposedAt: '2026-12-15T03:05:00.000Z',
  decidedAt: '2026-12-15T04:30:00.000Z',
  decidedBy: 'สมหญิง ทดสอบ',
  dismissalReason: null,
  triggers: [],
  rules: {
    version: 'episode-rules-synthetic-1',
    synthetic: true,
    startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
    endStatement: 'ยังไม่ประเมิน',
  },
  decision: null,
  areaHistory: [],
  adjustment: null,
};

export const UNIT_A = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' };
export const UNASSIGNED = { kind: 'unassigned' };

/** Someone with everything recorded that can be, and not yet followed up. */
export const RECORDED = {
  handle: 'h-recorded',
  personKey: 'm-recorded',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 82, basis: 'date' },
  residence: {
    village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
    subdistrictName: 'สมมติหนึ่ง',
    locationState: 'verified',
  },
  responsibleUnit: UNIT_A,
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
  contactNumbers: ['0810000145'],
  caregiver: { state: 'recorded', primary: { role: 'child', contactNumbers: ['0810000101'] } },
  followUp: { state: 'not_followed_up', last: null },
  dataQualityReviews: [],
};

/** Someone about whom nothing more than a registration is recorded. */
export const BARE = {
  ...RECORDED,
  handle: 'h-bare',
  personKey: 'm-bare',
  fullName: 'นายแก้ว สมมุติ',
  age: null,
  residence: null,
  responsibleUnit: UNASSIGNED,
  medicalDeviceDependency: { state: 'not_recorded' },
  contactNumbers: [],
  caregiver: { state: 'not_recorded' },
};

export const followedUp = (state: string, over: object = {}) => ({
  state,
  last: {
    result: 'reached',
    channel: 'phone',
    recorded: {
      // 10:12 in Thailand, on the day the list is read.
      effectiveAt: '2026-12-16T03:12:00.000Z',
      enteredAt: '2026-12-16T03:20:00.000Z',
      by: 'สมหญิง ทดสอบ',
      organization: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
    },
    ...over,
  },
});

export const counts = (
  notFollowedUp: number,
  pending: number,
  followed: number,
  unreachable: number,
) => ({
  not_followed_up: notFollowedUp,
  referral_pending: pending,
  followed_up: followed,
  unreachable,
});

/** Where the first of them lives, as the map is given it. */
export const PLACE = {
  placeKey: 'p-recorded',
  latitude: 0.05,
  longitude: 0.0625,
  people: [{ personKey: 'm-recorded', state: 'not_followed_up', page: 1 }],
};

export const listing = (over: object = {}) => ({
  episode: { episodeId: 'ep-1', name: CONFIRMED.name, area: CONFIRMED.area },
  guidance: null,
  people: [RECORDED],
  map: { places: [PLACE], unplacedDwellings: 0 },
  page: 1,
  pageSize: 50,
  total: 1,
  withoutResidence: 0,
  progress: [{ unit: UNIT_A, inArea: counts(1, 0, 0, 0), withoutResidence: 0 }],
  loadedAt: '2026-12-16T05:00:00.000Z',
  ...over,
});

export const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** No Protection Action yet: its section is tested in protection.test.tsx. */
const NO_PROTECTION = {
  types: [],
  actions: [],
  totals: [],
  subdistricts: [],
  recorder: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
};

/**
 * Fakes the API, and keeps every address the list was asked for by. `others` answers any other
 * path; without one of its own the map has its boundaries.
 */
export function serve(
  session: unknown,
  list: (asked: URLSearchParams) => unknown = () => listing(),
  episode: unknown = CONFIRMED,
  others: Record<string, () => unknown> = {},
) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    const answer = () => {
      if (url.pathname === '/api/me') return session;
      if (url.pathname === '/api/open-events') return { entries: [], incomplete: false };
      if (url.pathname === EPISODE) return episode;
      if (url.pathname === `${EPISODE}/protection-actions`) return NO_PROTECTION;
      const other = others[url.pathname];
      if (other) return other();
      if (url.pathname === BOUNDARIES) return { subdistricts: SUBDISTRICTS };
      if (url.pathname !== LIST) return refusal('NOT_FOUND', 404);
      asked.push(url.search);
      return list(url.searchParams);
    };
    return Promise.resolve(answer()).then((body) =>
      body instanceof Response ? body : Response.json(body),
    );
  });
  return asked;
}

export function renderEpisode(search = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/pm25/episodes/ep-1${search}`]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const people = () => screen.findByRole('table', { name: 'รายชื่อคนที่ติดตาม' });
export const rowOf = async (name: string) =>
  within(await people()).findByRole('row', { name: new RegExp(name) });
/** The cell under this column heading, in the row of this person. */
export async function cellOf(name: string, column: string) {
  const row = await rowOf(name);
  const headings = within(await people()).getAllByRole('columnheader');
  const index = headings.findIndex(({ textContent }) => textContent.includes(column));
  return within(row).getAllByRole('cell')[index]!;
}
export const address = () => screen.getByTestId('address').textContent;
