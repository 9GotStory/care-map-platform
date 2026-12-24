import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '@/App';
import { peoplePage } from './people-page';
import { HUB } from './person-hub';

/**
 * One Person's page and what is recorded from it, for screen tests: who reads it, the Person
 * as the API answers them, and the API faked at the fetch boundary. Synthetic Data only.
 */

export const UNIT_STAFF = {
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};
export const OFFICE = {
  ...UNIT_STAFF,
  user: { userId: 'u-office', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
};
export const RECORDED = { at: '2026-12-16T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
export const UNIT_ONE = { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };
export const UNIT_TWO = { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง' };
export const ADDRESS = {
  houseNumber: '21',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  subdistrict: { code: '990101', name: 'สมมติหนึ่ง' },
  location: { state: 'none', accuracyMeters: null },
};

export const ALIVE = {
  ...HUB,
  fullName: 'นางสมมติ ทดสอบ',
  sex: 'female',
  age: { years: 80, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1946 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', ...UNIT_ONE },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: { state: 'not_assessed' },
  memberships: { current: [], earlier: [] },
  adlHistory: [],
  dwelling: {
    ...ADDRESS,
    handle: 'dwelling-one',
    residenceFrom: '2026-12-01',
    dataQualityReviews: [],
  },
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: RECORDED,
    residence: RECORDED,
    health: null,
    responsibleUnit: RECORDED,
  },
  coResidents: [],
  contactNumbers: [],
  caregiver: { state: 'not_recorded' },
  caregivers: [],
  healthVolunteers: [],
  careNetworkHistory: [],
  devices: { state: 'not_recorded' },
  deviceHistory: [],
  toComplete: [],
  careHistory: [
    {
      responsibleUnit: { kind: 'unit', ...UNIT_ONE },
      from: RECORDED.at,
      to: null,
      recordedBy: RECORDED.by,
      reason: null,
    },
  ],
};

export const PERSON_PATH = '/api/modules/registry/people/handle-one';

export interface Call {
  method: string;
  path: string;
  body: unknown;
}
export type Handler = (call: Call) => Response | Promise<Response> | undefined;

export const refusal = (code: string, status = 409) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API: whatever `handler` answers first, then the Person's page and an empty list. */
export function serve(me: unknown, person: () => unknown, handler: Handler = () => undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    const text = input instanceof Request ? await input.clone().text() : init?.body;
    const call = { method, path: url.pathname, body: text ? JSON.parse(String(text)) : undefined };
    calls.push(call);
    const answered = handler(call);
    if (answered) return answered;
    if (call.path === PERSON_PATH) return Response.json({ person: person() });
    if (call.path === '/api/modules/registry/people') {
      return Response.json(peoplePage([]));
    }
    return refusal('NOT_FOUND', 404);
  });
  return calls;
}

export function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Renders the App at the browser's own address, for what `window.location` or its history decides. */
export function renderInBrowser() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  );
}

export const saves = (calls: readonly Call[]) => calls.filter(({ method }) => method === 'POST');
export const choose = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('radio', { name }));
export const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));
