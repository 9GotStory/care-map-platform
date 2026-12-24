import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '@/App';
import { Address } from './address';
import { BOUNDARIES, SUBDISTRICTS } from './boundaries';
import { DISTRICT_HEALTH_OFFICE } from './district-health-office';

/**
 * A Flood Event's list with the API faked at the fetch boundary, for the tests of its
 * screens. Synthetic Data only (ADR-0018): positions are in open sea.
 */

export const LIST = '/api/modules/flood/events/e-1/people';
export const EVENT_PATH = '/api/modules/flood/events/e-1';
const SAVE = '/api/modules/flood/events/e-1/evacuation-status';

export const me = (role: string) => ({
  user: { userId: 'u-flood', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
  activatedModules: ['registry', 'flood'],
});
export const DHO = me('district_health_office_staff');
export const UNIT = me('service_unit_staff');

export const EVENT = {
  eventId: 'e-1',
  name: 'น้ำท่วมสมมติ ธันวาคม',
  area: 'ต.สมมติหนึ่ง ทั้งตำบล',
  // 06:00 in Thailand.
  startedAt: '2026-12-14T23:00:00.000Z',
};

/** Someone with everything recorded that can be. */
export const RECORDED = {
  handle: 'h-recorded',
  personKey: 'm-recorded',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 82, basis: 'date' },
  houseNumber: '28/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
  subdistrictName: 'สมมติหนึ่ง',
  location: { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติ' },
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator', 'air_mattress'] },
  caregiver: { state: 'recorded', primary: { role: 'child', contactNumbers: ['0810000101'] } },
  eligible: true,
  enrollment: 'not_enrolled',
  dwellingAssessment: 'not_assessed',
  dataQualityReviews: [],
  orderNumber: null,
  priority: { state: 'not_calculable', reasons: ['no_criteria'], criteriaVersion: null },
  priorityOverride: null,
  plannedEvacuationLocation: null,
  evacuationStatus: { status: 'not_contacted', version: 0, recorded: null },
};

/** Someone about whom nothing more than a registration is recorded. */
export const BARE = {
  ...RECORDED,
  handle: 'h-bare',
  personKey: 'm-bare',
  fullName: 'นายแก้ว สมมุติ',
  age: null,
  location: { state: 'none' },
  responsibleUnit: { kind: 'unassigned' },
  medicalDeviceDependency: { state: 'not_recorded' },
  caregiver: { state: 'not_recorded' },
};

/** Where the first of them lives, as the map is given it. */
export const PLACE = {
  placeKey: 'p-recorded',
  latitude: 0.05,
  longitude: 0.0625,
  people: [{ personKey: 'm-recorded', orderNumber: null, status: 'not_contacted', page: 1 }],
};

/** Nobody in any status. */
export const NOBODY = {
  not_contacted: 0,
  awaiting: 0,
  evacuated: 0,
  staying_in_place: 0,
  unreachable: 0,
};

/** A list as a unit reads it: everyone on it is not yet contacted, unless a test says otherwise. */
export const listing = (over: { total?: number } & Record<string, unknown> = {}) => ({
  event: EVENT,
  people: [RECORDED],
  map: { places: [PLACE], unplaced: { dwellings: 0, orderNumbers: [] } },
  page: 1,
  pageSize: 50,
  total: 1,
  statusCounts: { ...NOBODY, not_contacted: over.total ?? 1 },
  peopleNotAssessed: over.total ?? 1,
  dwellingsNotAssessed: 1,
  unassigned: null,
  unassignedNotListed: null,
  devicesNotRecorded: 0,
  overview: null,
  // No criteria are in force unless a test says otherwise: the list is not ordered by urgency.
  priorityCriteria: null,
  mayOverridePriority: false,
  evacuationLocations: [
    {
      locationId: 'el-temple',
      name: 'วัดสมมติ',
      village: { villageNumber: 1, name: 'บ้านสมมติเหนือ', subdistrictName: 'สมมติหนึ่ง' },
    },
    { locationId: 'el-school', name: 'โรงเรียนสมมติ', village: null },
  ],
  // 10:00 in Thailand.
  loadedAt: '2026-12-15T03:00:00.000Z',
  ...over,
});

/** The event itself, as someone who may not change it reads it. */
export const EVENT_PAGE = {
  ...EVENT,
  history: [
    {
      kind: 'declared',
      area: EVENT.area,
      moved: null,
      // 08:10 in Thailand.
      changedAt: '2026-12-15T01:10:00.000Z',
      changedBy: 'สมหญิง ทดสอบ',
    },
  ],
  coordination: null,
};

export const OPEN_EVENT = {
  moduleId: 'flood',
  key: 'e-1',
  name: EVENT.name,
  area: EVENT.area,
  state: 'open',
  declaredAt: '2026-12-15T01:10:00.000Z',
  link: '/flood/events/e-1',
  becomesHome: true,
};

export type Answer = (url: URL) => Response | Promise<Response>;
/** The answer to saving an Evacuation Status, by what was sent. */
export type SaveAnswer = (update: Record<string, unknown>) => Response | Promise<Response>;
export const failure =
  (status: number, code: string): Answer =>
  () =>
    Response.json({ error: { code, message: 'x' } }, { status });
export const answerWith =
  (over: Parameters<typeof listing>[0] = {}): Answer =>
  () =>
    Response.json(listing(over));

/** Fakes the API, and keeps every address asked for. */
export function serve(
  session: unknown,
  list: Answer,
  openEvents: unknown[] = [],
  save?: SaveAnswer,
  /** Other saves, by the path they are sent to. */
  posts: Record<string, SaveAnswer> = {},
  boundaries: Answer = () => Response.json({ subdistricts: SUBDISTRICTS }),
) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    asked.push(url.pathname + url.search);
    if (url.pathname === '/api/me') return Response.json(session);
    if (url.pathname === '/api/open-events') {
      return Response.json({ entries: openEvents, incomplete: false });
    }
    if (url.pathname === LIST) return list(url);
    if (url.pathname === EVENT_PATH) return Response.json(EVENT_PAGE);
    if (url.pathname === BOUNDARIES) return boundaries(url);
    if (save && url.pathname === SAVE && init?.method === 'POST') {
      return save(JSON.parse(String(init.body)) as Record<string, unknown>);
    }
    const post = posts[url.pathname];
    if (post && init?.method === 'POST') {
      return post(JSON.parse(String(init.body)) as Record<string, unknown>);
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return asked;
}

export function renderAt(path = '/flood/events/e-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

export const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
/** The cell under this column heading, in the row of this person. */
export async function cellOf(name: string, column: string) {
  const row = await rowOf(name);
  // A heading that sorts holds its label twice, one for each width: its name says it once.
  const headings = screen
    .getAllByRole('columnheader')
    .map((heading) => heading.getAttribute('aria-label') ?? heading.textContent);
  return within(row).getAllByRole('cell')[headings.indexOf(column)]!;
}
